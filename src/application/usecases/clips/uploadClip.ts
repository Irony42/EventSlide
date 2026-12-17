import { ClipJob } from '../../../domain/clips/clipJob'
import { clipQueueFull } from '../../../domain/clips/clipQueue'
import { ClipTrim } from '../../../domain/clips/clipTrim'
import type { ClipJobStatus } from '../../../domain/clips/clipJobStatus'
import { Caption } from '../../../domain/photos/caption'
import { ContentHash } from '../../../domain/photos/contentHash'
import type { PhotoAuthor } from '../../../domain/photos/photo'
import { admissionRefusalError } from '../../../domain/events/admission'
import { DomainError } from '../../../domain/shared/errors'
import type { ClipJobId, EventId, MissionId, PhotoId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { ClientRepository } from '../../ports/clientRepository'
import type {
  ClipAdmissionLimits,
  ClipJobRepository,
  ClipRefusal,
} from '../../ports/clipJobRepository'
import type { Clock } from '../../ports/clock'
import type { ContentHasher } from '../../ports/contentHasher'
import type { EventBus } from '../../ports/eventBus'
import type { EventRepository } from '../../ports/eventRepository'
import type { IdGenerator } from '../../ports/idGenerator'
import type { Logger } from '../../ports/logger'
import type { MissionRepository } from '../../ports/missionRepository'
import { type MediaStore } from '../../ports/mediaStore'
import { STAGED_SOURCE } from '../../../domain/photos/mediaVariant'
import type { PhotoRepository } from '../../ports/photoRepository'
import type { VideoTranscoder } from '../../ports/videoTranscoder'
import { isQuotaRefusal } from '../../../domain/stats/statsMetric'
import { clientBytesOf, clientContextOf } from '../clients/clientContextOf'
import type { RecordEngagement } from '../stats/recordEngagement'

/**
 * Staging a clip: everything that has to happen while the guest is still holding the
 * request open, and nothing that does not.
 *
 * A clip is not a photo with a different extension. Transcoding fifteen seconds of 4K
 * HEVC is seconds of a core, and doing it inline would hold the guest's phone on a
 * spinner over venue Wi-Fi, block the request slot, and — twelve at a time behind the
 * upload limiter — take the wall down with it. So this use case does the cheap, decisive
 * work and hands the rest to a queue:
 *
 * 1. the event gate, as guest photo ingest has it;
 * 2. the **signature** check, which starts no process, so a renamed PDF is refused
 *    before a byte reaches the disk — the same ordering as magic bytes before `sharp`;
 * 3. backpressure, which is a `429` and never the quota's `413`;
 * 4. one fact on the bus, which is what wakes the worker rather than making it wait for
 *    a tick sized for an idle evening.
 *
 * The `photos` row does not exist yet and will not until the transcode succeeds. That is
 * the design, not an omission: it is what makes a half-encoded clip on the projector
 * something nobody has to filter out.
 */

export interface UploadClipFile {
  readonly bytes: Uint8Array
  /** Metadata echoed nowhere and never a path. Kept for the log line only. */
  readonly declaredName: string
}

export interface UploadClipInput {
  readonly eventId: EventId
  readonly author: PhotoAuthor
  readonly file: UploadClipFile
  readonly caption?: string | null
  /** The part of a too-long recording to keep, from the start of `file`; both or neither. */
  readonly trim?: { readonly startMs: number; readonly endMs: number } | null
  /**
   * The prompt the guest had selected when they picked the clip, if any (roadmap §2.1), as a
   * photograph's is. Resolved against this event here; one that does not resolve drops the tag
   * and keeps the clip — see `resolveMission`.
   */
  readonly missionId?: MissionId | null
}

export interface UploadClipLimits {
  /**
   * How many clips may be waiting or running across the whole box before an upload is
   * told to come back. Process-wide because the worker is — see
   * `src/domain/clips/clipQueue.ts`.
   */
  readonly maxQueuedClips: number
  /** The same backpressure, scoped to one event — see `ClipAdmissionLimits`. */
  readonly maxQueuedClipsPerEvent: number
  /** `MAX_CLIP_SECONDS`, in milliseconds: what a trimmed range may not exceed. */
  readonly maxDurationMs: number
}

export interface UploadClipDeps {
  readonly events: EventRepository
  /**
   * For the ceilings of the event's client (roadmap §10.5): `clips_allowed`,
   * `max_total_bytes` across its events and `max_event_quota_bytes`. Read only for an event
   * that has a client — see `clientContextOf`.
   */
  readonly clients: ClientRepository
  readonly clips: ClipJobRepository
  readonly photos: PhotoRepository
  /** Where a `missionId` is resolved, against this event. */
  readonly missions: MissionRepository
  readonly media: MediaStore
  readonly transcoder: VideoTranscoder
  readonly hasher: ContentHasher
  readonly bus: EventBus
  readonly clock: Clock
  readonly ids: IdGenerator
  readonly logger: Logger
  readonly limits: UploadClipLimits
  /** Counts a clip refused for want of room (spec 44, section 5.2). Absent: nothing is counted. */
  readonly engagement?: RecordEngagement
}

export interface UploadClipResult {
  readonly clipJobId: ClipJobId
  readonly status: ClipJobStatus
  /** The row this job will produce, so a client can start watching for it. */
  readonly photoId: PhotoId
  /** The stable code behind a `failed` status — a retry of a clip already given up on. */
  readonly failureCode: string | null
  /**
   * True when these exact bytes were already staged for this event — the retry after a
   * dropped upload. A success, not a failure: the guest's clip is in hand.
   *
   * Deliberately **not** on the wire: what a client acts on is the status, and a second
   * flag saying the same thing twice is a second thing to keep in step.
   */
  readonly duplicate: boolean
}

export type UploadClip = (input: UploadClipInput) => Promise<Result<UploadClipResult, DomainError>>

/** What a refusal at the door is answered with. One place, so the three reasons cannot drift. */
const refusalError = (refusal: ClipRefusal, byteSize: number): DomainError => {
  switch (refusal.reason) {
    case 'queueFull':
      // `refusal.maxDepth` names whichever cap actually refused this — the box-wide one or
      // this event's own — rather than assuming it was the former.
      return clipQueueFull(refusal.depth, refusal.maxDepth)
    case 'quotaExceeded':
    case 'clientStorageFull':
      return admissionRefusalError(refusal, byteSize)
  }
}

/**
 * The mission tag of a clip, resolved against **this** event: the id is the one thing in the
 * request that the guest's phone chose, so the scoped lookup is the tenant boundary, and what
 * is stored is the id the repository handed back.
 *
 * **An unresolvable tag drops the tag and keeps the clip**, exactly as `uploadPhotos` does and
 * for the same reason: the bytes were never the problem, and a clip is eighty megabytes a guest
 * will not push twice because a host retyped a mission while they were filming.
 */
const resolveMission = async (
  { missions, logger }: Pick<UploadClipDeps, 'missions' | 'logger'>,
  eventId: EventId,
  missionId: MissionId | null | undefined,
): Promise<MissionId | null> => {
  if (missionId === undefined || missionId === null) return null
  const found = await missions.findById(eventId, missionId)
  if (found === null) {
    logger.warn('a clip named a mission this event does not have; storing it untagged', {
      eventId,
      missionId,
    })
  }
  return found?.id ?? null
}

/** The answer for bytes this event already has a job for. */
const alreadyStaged = (held: ClipJob): Result<UploadClipResult, DomainError> =>
  ok({
    clipJobId: held.id,
    failureCode: held.failureCode,
    status: held.status,
    photoId: held.photoId,
    duplicate: true,
  })

/**
 * Does a job for these bytes still mean something?
 *
 * The repository answers only with `queued`, `running` or `done` — a `failed` row is
 * a verdict about the album or about a machine, and an album empties, so it must
 * never block a fresh attempt. The one thing a status cannot express is the last
 * case: a **`done` job whose photo has been deleted**. `deletePhoto` retires the job,
 * so this is the crash between those two writes rather than the ordinary path; if the
 * row is gone, so is the reason to dedupe, and the guest gets a new job.
 */
const stillMeaningful = async (
  photos: PhotoRepository,
  eventId: EventId,
  held: ClipJob,
): Promise<boolean> => {
  if (held.status !== 'done') return true
  // `locate`: a taken-down photograph still exists (launch review S5), and treating it as gone
  // would let the same bytes be uploaded again as a new job.
  const written = await photos.locate(held.photoId)
  return written !== null && written.eventId === eventId
}

/**
 * Reserves the job's place in the queue — the row, before the bytes. Answers `null` when the
 * place is reserved and the request goes on, or with the request's final answer: an identical
 * clip's job, a refusal against committed state, or a failed reservation.
 *
 * **The row first, then the bytes.** This ordering is the whole of the quota story.
 *
 * The quota is computed from rows — `photos.byte_size` plus the staged sources — so
 * while the bytes went first, every refused upload had already written up to
 * `MAX_CLIP_BYTES` that nothing counted, for as long as it took the reconciliation
 * sweep to come round. A table of guests all forwarding the same video from the group
 * chat would pass the check one at a time and fill the disk between them, and ENOSPC
 * takes photo ingest and the wall down with it.
 *
 * Reserving first buys three things at once. A refusal costs **zero bytes**, because
 * nothing has been written yet. The reservation is charged to the event from the
 * instant it exists, so the burst above is refused honestly. And deleting becomes
 * safe again — the row *is* the proof of ownership, since the unique index means no
 * other request can be holding that digest.
 *
 * Depth, quota and uniqueness are still decided inside this one transaction, which is
 * what makes them a bound rather than a hope.
 */
const reserveSlot = async (
  { clips, photos, logger }: Pick<UploadClipDeps, 'clips' | 'photos' | 'logger'>,
  job: ClipJob,
  digest: ContentHash,
  limits: ClipAdmissionLimits,
): Promise<Result<UploadClipResult, DomainError> | null> => {
  const { eventId } = job
  let admission
  try {
    admission = await clips.stage(job, limits)
  } catch (cause) {
    // **A raise here is not necessarily a failure.** The port says `stage` raises on a
    // second job for bytes this event already holds — the dedupe look in the caller and this
    // insert are separated by an `await`, so two guests sending the same video from the
    // group chat both miss it. Asking again tells the two apart without matching on a
    // driver's message: if those bytes now have a job, this upload's outcome is that
    // job. Nothing was written either way, so there is nothing to clean up.
    const winner = await clips.findBySourceHash(eventId, digest)
    if (winner !== null && (await stillMeaningful(photos, eventId, winner))) {
      logger.info('an identical clip was reserved first; answering with the job it made', {
        eventId,
        clipJobId: winner.id,
      })
      return alreadyStaged(winner)
    }

    logger.error('could not reserve a place in the transcode queue', {
      eventId,
      cause: String(cause),
    })
    return err(DomainError.unexpected('clip.stageFailed'))
  }

  const refusal = admission.refusal
  if (refusal !== null) {
    // Refused against committed state, and **nothing has been written**: that is the
    // point of reserving first.
    return err(refusalError(refusal, job.sourceByteSize))
  }
  return null
}

/**
 * Give the reservation back, with anything that landed under its digest.
 *
 * Safe to delete here, and this is the only place in the upload path where that is
 * true: the reservation is committed and the unique index covers it, so no other
 * request can be holding this digest. Contrast the old shape, where the bytes went
 * first and a refusal was deleting by a name it could not prove it owned.
 *
 * **The bytes go first, and the order is the whole of that argument.** Deleting the
 * row first releases the digest, so a re-upload can reserve it in the gap and the
 * unlink then takes *its* source — the sentence above would be describing an index
 * entry that no longer existed by the time it mattered. `transcodeNextClip.giveUpOn`
 * is ordered the same way for the same reason.
 *
 * Best effort on the media, for the reason `transcodeNextClip.discard` gives at
 * length: a file that will not unlink is a leak the reconciliation sweep collects,
 * while an exception escaping here would leave the reservation charging the event and
 * holding a queue slot until something reaped it.
 */
const releaseReservation = async (
  { clips, media, logger }: Pick<UploadClipDeps, 'clips' | 'media' | 'logger'>,
  job: ClipJob,
  digest: ContentHash,
): Promise<void> => {
  await media.delete(job.eventId, digest).catch((cause: unknown) => {
    logger.warn('could not remove a reserved clip’s source; left for the sweep', {
      eventId: job.eventId,
      cause: String(cause),
    })
  })
  await clips.deleteForPhoto(job.eventId, job.photoId)
}

/**
 * Writes the staged source and flips the reserved job to `queued`, giving the reservation back
 * when either step fails. Answers the queued job, or the failure.
 */
const handOverToQueue = async (
  deps: Pick<UploadClipDeps, 'clips' | 'media' | 'clock' | 'logger'>,
  job: ClipJob,
  digest: ContentHash,
  bytes: Uint8Array,
): Promise<Result<ClipJob, DomainError>> => {
  const { clips, media, clock, logger } = deps
  const { eventId } = job

  try {
    await media.put(eventId, digest, STAGED_SOURCE, bytes)
  } catch (cause) {
    logger.error('could not stage a clip for transcoding', {
      eventId,
      cause: String(cause),
    })
    await releaseReservation(deps, job, digest)
    return err(DomainError.unexpected('clip.stageFailed'))
  }

  // The bytes are there. Only now may the worker see it — `isDue` is `queued` only, so
  // until this lands nothing can claim a job whose source might not exist.
  //
  // `ready()` throws rather than answering, and it is **inside** the try for that
  // reason: unreachable today (its only caller is here, on a job `create` just made),
  // but if it ever did throw from outside one, the source would be on the disk, the row
  // would stay `reserved`, the digest would stay locked against the guest's own retry,
  // and the reaper would not touch it for five minutes. One `catch` covers both.
  let queued
  let ready
  try {
    ready = job.ready(clock.now())
    queued = await clips.save(ready)
  } catch (cause) {
    logger.error('could not hand a staged clip to the queue', {
      eventId,
      cause: String(cause),
    })
    await releaseReservation(deps, job, digest)
    return err(DomainError.unexpected('clip.stageFailed'))
  }

  if (!queued) {
    /**
     * **The one exit that deletes nothing, and the only one where it would be wrong.**
     *
     * Every other failure above still holds its reservation, and that row is what makes
     * removing the source safe: the unique index means no other request can be holding
     * this digest. Here the row is gone — reaped as wreckage, or taken with a purged
     * event — so that proof has evaporated, and the guest may already have re-uploaded
     * the same video onto a fresh reservation holding these very bytes. Unlinking would
     * take its source out from under it, which is the mistake `transcodeNextClip.finish`
     * refuses to make about the identical situation.
     *
     * So the bytes stay, and `sweepOrphanedMedia` collects them if nothing names them:
     * it asks the database rather than guessing, and will not touch anything written in
     * the last few minutes.
     */
    logger.warn('a clip’s reservation was gone before its bytes were handed over', {
      eventId,
      clipJobId: job.id,
    })
    return err(DomainError.unexpected('clip.stageFailed'))
  }
  return ok(ready)
}

export const makeUploadClip = (deps: UploadClipDeps): UploadClip => {
  const {
    events,
    clients,
    clips,
    photos,
    transcoder,
    hasher,
    bus,
    clock,
    ids,
    logger,
    limits,
    engagement,
  } = deps
  const upload: UploadClip = async ({ eventId, author, file, caption, trim, missionId }) => {
    const event = await events.findById(eventId)
    if (event === null) return err(DomainError.notFound('event.notFound'))

    if (!event.acceptsUploads()) {
      return err(DomainError.conflict('event.notAcceptingUploads', { status: event.status }))
    }

    const settings = event.settings

    // The client's ceilings, for an event that has one. `clips_allowed` is judged here and the
    // two byte ceilings in the transaction below.
    const context = await clientContextOf(clients, event)
    const ceilings = context?.ceilings ?? null

    // A host's switch **or** the client's plan. `clips_allowed` is checked even when the
    // event's own setting says yes, because that is exactly the downgrade case: a client
    // moved to a plan without video keeps events created with it switched on. The guest is
    // told the same thing either way — video is not available here — and not which of the
    // two it was, which is not theirs to know.
    if (!event.acceptsClips(ceilings)) {
      return err(DomainError.forbidden('event.clipsNotAllowed'))
    }

    // The host allows video; this box cannot do it. Refused **here**, while the guest is
    // still holding the request, rather than by accepting eighty megabytes, answering
    // 202, and letting them discover by polling that the job they were told was accepted
    // had already failed. Costs nothing: the capability was decided once at boot.
    if (!transcoder.available()) {
      logger.error('a clip was offered to a deployment with no video encoder', { eventId })
      return err(DomainError.unexpected('clip.transcoderUnavailable'))
    }

    const parsedCaption = Caption.createOptional(caption)
    if (!parsedCaption.ok) return parsedCaption
    if (parsedCaption.value !== null && !settings.allowCaptions) {
      return err(DomainError.forbidden('event.captionsNotAllowed'))
    }

    // The guest's range, judged against the configured cap before a byte is staged. Absent is
    // "all of it", which the worker then holds to the cap on the source's own duration.
    let parsedTrim: ClipTrim | null = null
    if (trim !== undefined && trim !== null) {
      const range = ClipTrim.create(trim.startMs, trim.endMs, limits.maxDurationMs)
      if (!range.ok) return range
      parsedTrim = range.value
    }

    // Signature before anything else touches the disk. This starts no process — see the
    // note on `VideoTranscoder.identify` — so a renamed document costs the box nothing
    // and the guest is told immediately rather than twenty seconds into a queue.
    if (transcoder.identify(file.bytes) === null) {
      return err(DomainError.invalid('clip.unsupportedFormat'))
    }

    // No separate "is it empty" check: `ClipJob.create` is the one gate on the staged
    // size, because those bytes are charged to a quota the instant the row exists and a
    // second spelling of the same rule is a second thing to keep in step.
    const byteSize = file.bytes.byteLength

    const digest = ContentHash.create(hasher.sha256Hex(file.bytes))
    if (!digest.ok) {
      logger.error('content hasher returned something that is not a sha-256 digest', {
        eventId,
        code: digest.error.code,
      })
      return err(DomainError.unexpected('photo.hashFailed'))
    }

    // The retry on venue Wi-Fi. The same bytes staged twice would be two jobs, two
    // transcodes and two slides; this is why the job carries the digest of the *source*.
    //
    // **This look is not the decision.** It is separated from the insert by an `await`
    // and an up-to-80 MB write, so two guests sending the same video from the group chat
    // both miss it. The unique index is what decides; see `reserveSlot`.
    const existing = await clips.findBySourceHash(eventId, digest.value)
    if (existing !== null && (await stillMeaningful(photos, eventId, existing))) {
      return alreadyStaged(existing)
    }

    // After the dedupe look: a retry of bytes already staged keeps the job it already has, and
    // costs no lookup.
    const mission = await resolveMission(deps, eventId, missionId)

    const now = clock.now()
    const job = ClipJob.create(
      {
        eventId,
        author,
        sourceHash: digest.value,
        sourceByteSize: byteSize,
        caption: parsedCaption.value,
        trim: parsedTrim,
        missionId: mission,
      },
      ids.clipJobId(),
      // Minted here, before any transcode: a crash between the photo insert and the
      // job's `done` is then a lookup rather than a duplicate row or an orphan.
      ids.photoId(),
      now,
    )
    // Fails closed on a source the entity will not accept — an empty upload that an
    // adapter's signature check waved through. Nothing has been written yet.
    if (!job.ok) return job

    const early = await reserveSlot(deps, job.value, digest.value, {
      quotaBytes: event.effectiveQuotaBytes(ceilings),
      maxQueuedClips: limits.maxQueuedClips,
      maxQueuedClipsPerEvent: limits.maxQueuedClipsPerEvent,
      clientBytes: clientBytesOf(context),
    })
    if (early !== null) return early

    const handedOver = await handOverToQueue(deps, job.value, digest.value, file.bytes)
    if (!handedOver.ok) return handedOver
    const ready = handedOver.value

    // Last, after the row says the bytes are there: a subscriber must never learn about
    // work that cannot be done yet. This is what wakes the worker.
    bus.publish({ type: 'clip.queued', eventId, clipJobId: ready.id })

    return ok({
      clipJobId: ready.id,
      failureCode: ready.failureCode,
      status: ready.status,
      photoId: ready.photoId,
      duplicate: false,
    })
  }

  return async (input) => {
    const result = await upload(input)
    if (!result.ok && engagement !== undefined && isQuotaRefusal(result.error.code)) {
      await engagement({ eventId: input.eventId, metric: 'uploadQuotaReached', delta: 1 })
    }
    return result
  }
}
