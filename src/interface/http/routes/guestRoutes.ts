import { Router, type RequestHandler } from 'express'
import multer from 'multer'
import { resolve } from 'node:path'
import type { Event } from '../../../domain/events/event'
import type { Guest } from '../../../domain/guests/guest'
import type { Photo, PhotoActor } from '../../../domain/photos/photo'
import { DomainError } from '../../../domain/shared/errors'
import { asChallengeId, asGuestId, asMissionId, asPhotoId } from '../../../domain/shared/ids'
import { multipartBody } from '../middleware/multipartBody'
import { withGuest } from '../middleware/scope'
import { GUEST_COOKIE, deferToHostSurface, requireGuest } from '../middleware/authz'
import { createDiskSpaceGuard } from '../middleware/diskSpaceGuard'
import { countUploadRefusals } from '../middleware/uploadRefusalCounter'
import { createPhotoQueueGuard } from '../middleware/photoQueueGuard'
import { createSpool } from '../middleware/spoolStorage'
import {
  guestWriteLimiter,
  reactionGuestLimiter,
  reactionLimiter,
  SAVES_PER_ADDRESS_PER_MINUTE,
  SAVES_PER_GUEST_PER_MINUTE,
  saveAddressLimiter,
  saveConcurrencyLimiter,
  saveGuestLimiter,
  uploadBodyDeadline,
  uploadConcurrencyLimiter,
  uploadGuestLimiter,
  uploadLimiter,
} from '../middleware/rateLimit'
import {
  toGuestChallengeDto,
  toGuestMissionDto,
  revealView,
  toGuestPhotoDto,
  toReactionsDto,
  toEventBrandDto,
  toEventThemeDto,
  toRenamedGuestDto,
  toUploadResponseDto,
} from '../presenters/presenters'
import { sendError, sendJson, sendResult, sendResultNoContent } from '../presenters/send'
import { serveRanged } from '../presenters/serveRanged'
import {
  captionBody,
  guestParams,
  photoParams,
  reactionBody,
  reactionParams,
  renameGuestBody,
  testTokenHeader,
  uploadFields,
} from '../schemas/requestSchemas'
import type { HttpDeps } from '../types'
import type {
  ErasedContributionDto,
  GuestMissionListResponseDto,
  MyPhotosDto,
} from '../presenters/dto'
import type { HttpUseCases } from '../useCases'

/**
 * The guest surface: a phone, one thumb, and a venue's Wi-Fi.
 *
 * Every route here is gated by `requireGuest`, which resolves the HMAC device token
 * **against the event in the path** — the cross-event attack (a guest at one wedding
 * pointing their own cookie at another event's upload endpoint) is refused there, not
 * here. Because it also resolves the event, no handler re-reads `:eventSlug`: the slug
 * is already parsed by `Slug.create` and turned into an `Event`, so a handler parses
 * only the parts of the request it reads itself.
 *
 * A photo belonging to another event answers **404**, and that is not an accident of
 * implementation: every use case below takes the event id from `req.context.event` and
 * the repository has no `findById(photoId)` at all, so the wrong event genuinely
 * misses. A 403 would confirm the photo exists and turn this into an enumeration
 * oracle over other people's evenings.
 *
 * One path is shared with the host surface: `DELETE /events/:eventSlug/photos/:photoId`
 * is a guest taking back their own photo *and* a moderator removing any photo, in both
 * sections of docs/API.md. `server.ts` mounts this router first, so that route defers —
 * see `deferToHostSurface` in `middleware/authz.ts`, which asks membership before the cookie.
 */

/**
 * What this module needs from the application, and nothing more.
 *
 * A `Pick` rather than the whole `HttpUseCases`, for the same reason `HttpUseCases`
 * exists rather than an import from the container: the module states its requirements
 * and the caller proves it satisfies them. `RouteDeps` is assignable to this, so
 * `server.ts` passes its bag unchanged — and a test can build seven use cases instead
 * of thirty.
 */
export interface GuestRouteDeps {
  readonly deps: HttpDeps
  readonly usecases: Pick<
    HttpUseCases,
    | 'uploadPhotos'
    | 'recordEngagement'
    | 'listGuestPhotos'
    | 'deletePhoto'
    | 'setPhotoCaption'
    | 'reactToPhoto'
    | 'withdrawReaction'
    | 'renameGuest'
    | 'eraseGuestContribution'
    | 'getPhotoReactions'
    | 'getGuestChecklist'
    | 'saveGuestPhoto'
  >
  /**
   * Where the files of an upload are staged while it arrives: under `MEDIA_ROOT`, the directory a
   * clip and a voice message stage in (`clips.uploadTempDir`), emptied at boot. **Required**: a
   * photo route built without it would have nowhere to put a byte, and there is deliberately no
   * fallback to `os.tmpdir()` (the container is read-only, with a tmpfs charged to the memory
   * cgroup).
   */
  readonly uploadTempDir: string
  /**
   * The aggregate byte bound, overridable so a test can reach it in bytes rather than
   * in hundreds of megabytes. Same arrangement as `streamConnectionLimiter`'s two
   * ceilings, and for the same reason. Production leaves it alone.
   */
  readonly maxUploadBytesPerRequest?: number
  /**
   * The upload bucket, **built by the caller so the clip route can share this one**.
   *
   * `express-rate-limit` mints a fresh `MemoryStore` per call, so two
   * `uploadLimiter(...)` calls are two independent allowances: a guest who had spent
   * the photo budget still had a whole clip budget, and the documented per-guest upload
   * rate was quietly double what it said. One instance, passed in, is what makes "a
   * guest sending clips and photos at once is one guest" true rather than written down.
   *
   * Optional only so a test can mount this router alone; production passes it.
   */
  readonly uploadRateLimiter?: RequestHandler
  /**
   * The second upload stage, per **guest** and event, mounted right after `requireGuest`. Built
   * by the caller and shared with the clip route for the reason `uploadRateLimiter` gives.
   */
  readonly uploadGuestRateLimiter?: RequestHandler
  /**
   * The bucket for the guest's other writes (HTTP-H-01): a caption, taking a photo back,
   * withdrawing a reaction, renaming oneself - and, from `privacyNoticeRoutes`, acknowledging
   * the notice.
   * **Built by the caller so that router can share this one**, for the reason
   * `uploadRateLimiter` gives: a guest doing two of them is one guest.
   *
   * Optional only so a test can mount this router alone; production passes it. Absent, one
   * is built here, so a route mounted without it is limited rather than open.
   */
  readonly guestWriteRateLimiter?: RequestHandler
  /**
   * The upload concurrency semaphore (G3-06 / P4-10), **shared with the clip route**
   * for the same reason `uploadRateLimiter` is: a guest sending a photo and a clip at
   * once is one guest, and a slot held by each independently would double the real
   * ceiling `MAX_CONCURRENT_UPLOAD_REQUESTS` names.
   *
   * Optional only so a test can mount this router alone; production passes it.
   */
  readonly uploadConcurrencyLimiter?: RequestHandler
  /**
   * The three bounds of `GET .../photos/:photoId/save` (spec 24, section 5.4): per address and
   * event ahead of `requireGuest`, per guest right after it, and the concurrency of the route.
   * Built here from the constants when absent; a parameter so that a test reaches a limit in three
   * requests instead of forty or six hundred. Only this route uses them, so there is no second
   * router to share an instance with.
   */
  readonly saveAddressRateLimiter?: RequestHandler
  readonly saveGuestRateLimiter?: RequestHandler
  readonly saveConcurrencyLimiter?: RequestHandler
  /**
   * The refusal when too many photograph requests wait at the processing gate. Built from `deps`
   * when absent: it holds no state, the depth it reads is the gate's.
   */
  readonly photoQueueGuard?: RequestHandler
  /** The deadline for the body to arrive (review S2). Built from `deps` when absent. */
  readonly bodyDeadline?: RequestHandler
  /**
   * The free-disk-space guard (G3-06 / P4-10). Built from `deps` when absent — unlike
   * the two limiters above, nothing here is mutable shared state, so there is no
   * correctness reason the clip route must reuse this exact instance, only the same
   * configuration both already read from `deps`.
   */
  readonly diskSpaceGuard?: RequestHandler
}

/** The multipart field name. Anything else is `LIMIT_UNEXPECTED_FILE` from multer. */
const PHOTOS_FIELD = 'photos'

/**
 * A ceiling on text parts, not a schema.
 *
 * `uploadFields` reads two (`caption` and `missionId`) and is `.strict()`, so extras are a 400
 * either way — but the schema only runs once the whole body has been buffered, and a
 * client streaming a hundred thousand tiny fields would exhaust memory before it got a
 * chance. This stops that at the parser.
 */
const MAX_TEXT_FIELDS = 4

/**
 * How many bytes **one request** may stage on disk, across every file in it.
 *
 * This is the number multer does not have. `limits.fileSize` bounds one file and
 * `limits.files` bounds the count; nothing bounds the product, and the product is what
 * a single request can stage — 20 x 25 MB = 500 MB at the defaults, on the volume the
 * operator gave the container, with `sharp` still to decode each accepted image into three
 * variants. The upload limiter does not cover this: it bounds requests per minute, and the
 * concurrency semaphore bounds how many requests are in flight, not what each one holds.
 *
 * 150 MB leaves the guest flow untouched and the arithmetic honest. A phone photo is
 * 2-5 MB, so the twenty the picker allows are 40-100 MB — a real batch off a real
 * phone stays inside this, and what does not is a batch nobody assembled by hand. On
 * the other side, one request now costs the disk at most 150 MB rather than 500 MB, which
 * is what makes the free space the upload guard looks for a number an operator can reason
 * about instead of a hope.
 *
 * It is a constant rather than configuration because `HttpConfig` is the slice of
 * settings the HTTP layer is given, and widening it reaches `src/interface/http/types.ts`
 * and `src/main/container.ts`. The relationship an operator does need — that raising
 * `MAX_UPLOAD_BYTES` past this raises what one request may stage — is written in
 * `.env.example` and in `compose.yaml`.
 */
const MAX_UPLOAD_BYTES_PER_REQUEST = 150_000_000

const actorFor = (guest: Guest): PhotoActor => ({ kind: 'guest', guestId: guest.id })

/**
 * Whether this guest may still take their own photo back: the button the phone shows.
 *
 * Not a rule of this module. `Photo.deletionVerdict` is the one predicate - the host's switch over
 * the whole feature, then their own photo, not yet on the wall, inside the grace window - and
 * `deletePhoto` acts on the same verdict, so the DTO cannot promise a button the server then
 * refuses (HTTP-M-10; a test used to be all that held the two copies together).
 */
const canGuestDelete = (event: Event, photo: Photo, guest: Guest, now: Date): boolean =>
  photo.deletionVerdict(actorFor(guest), now, event.settings) === 'allowed'

export const guestRoutes = ({
  deps,
  usecases,
  uploadTempDir,
  maxUploadBytesPerRequest = MAX_UPLOAD_BYTES_PER_REQUEST,
  uploadRateLimiter = uploadLimiter(deps.config.rateLimits.uploadPerIpPerMinute),
  uploadGuestRateLimiter = uploadGuestLimiter(deps.config.rateLimits.uploadPerMinute),
  guestWriteRateLimiter = guestWriteLimiter(deps.config.rateLimits.guestWritePerMinute),
  uploadConcurrencyLimiter: concurrencyLimiter = uploadConcurrencyLimiter({
    max: deps.config.uploads.maxConcurrentRequests,
    perEvent: deps.config.uploads.maxConcurrentRequestsPerEvent,
  }),
  saveAddressRateLimiter = saveAddressLimiter(SAVES_PER_ADDRESS_PER_MINUTE),
  saveGuestRateLimiter = saveGuestLimiter(SAVES_PER_GUEST_PER_MINUTE),
  saveConcurrencyLimiter: saveOpenLimiter = saveConcurrencyLimiter(),
  photoQueueGuard = createPhotoQueueGuard({
    depth: deps.photoQueueDepth,
    max: deps.config.uploads.maxQueuedPhotoRequests,
  }),
  bodyDeadline = uploadBodyDeadline(deps.config.uploads.bodyTimeoutMs),
  diskSpaceGuard = createDiskSpaceGuard({
    checker: deps.diskSpaceChecker,
    paths: deps.config.storage.diskSpacePaths,
    minFreeBytes: deps.config.storage.minFreeDiskBytes,
  }),
}: GuestRouteDeps): Router => {
  const router = Router()

  /**
   * The aggregate bound, never smaller than the one file the operator said was fine.
   *
   * `MAX_UPLOAD_BYTES` is an explicit statement that a file of that size is acceptable,
   * so a per-request ceiling below it would be a configuration arguing with itself: the
   * guest would be refused at a size the same operator had just permitted, and no
   * combination of settings could send one photo. Taking the larger of the two keeps
   * the bound meaningful — the worst case is `max(150 MB, MAX_UPLOAD_BYTES)` and never
   * the `MAX_UPLOAD_BYTES x MAX_FILES_PER_UPLOAD` product again — while leaving the
   * only lever that can raise it the one `.env.example` ties to the memory limit.
   */
  const perRequestBytes = Math.max(maxUploadBytesPerRequest, deps.config.uploads.maxBytes)

  /**
   * Disk, one file at a time in the heap, and not `os.tmpdir()`.
   *
   * Each photograph streams to a file under `uploadTempDir` as it arrives, so a request on venue
   * Wi-Fi that takes minutes to send its body holds disk, not heap, for those minutes: the bytes of
   * a photograph are read back **one file at a time**, when the use case reaches it (see
   * `UploadFile`), instead of every file of the request sitting in memory until it is answered.
   * That choice needs a cleanup on every exit path, which is where 1.0 leaked, so it is the
   * heart of {@link createSpool}: no file outlives its request, whichever way the request ends.
   *
   * The three limits below bound what one request may stage: `fileSize` per file, `files` by count,
   * and the spool across the request, which is the one multer has no setting for. multer's own limit
   * errors are already translated by the error handler. Not `os.tmpdir()`: the container runs
   * `read_only: true` with a small tmpfs charged to the memory cgroup, so a file written there is
   * a file written to the budget disk staging was chosen to spare.
   *
   * Deliberately **no `fileFilter`**. It could only inspect `file.mimetype`, which is a
   * string the client chose; trusting it is the exact 1.0 defect. The format is
   * identified from the bytes, by the use case, from the header.
   */
  const spool = createSpool({
    stagedUploads: deps.stagedUploads,
    directory: resolve(uploadTempDir),
    maxBytesPerRequest: perRequestBytes,
  })
  /** The handler owns the staged files from the first line of its `try` and sweeps them in its `finally`; the spool's own backstops cover the exits before that. */
  const uploadGuest = { adopt: spool.adopt, cleanup: spool.sweep }

  const uploads = multer({
    storage: spool.storage,
    limits: {
      fileSize: deps.config.uploads.maxBytes,
      files: deps.config.uploads.maxFiles,
      fields: MAX_TEXT_FIELDS,
    },
  })

  /**
   * The upload. The only public write in the product.
   *
   * **Two rate stages.** The first, per address and event, runs before authorization on purpose:
   * a flood must be dropped before it costs a token verification and two repository reads.
   * The second, per guest, runs right after `requireGuest`: a guest over their budget is refused
   * before taking an upload slot. The concurrency semaphore comes **after** both (review S2): it
   * counts slots per event, and a request with no valid token must not be able to hold one. It,
   * the body deadline and the disk-space guard (G3-06 / P4-10) still run ahead of the multipart
   * parser: a box at its upload ceiling or nearly out of room refuses before a single byte of
   * buffering, and a body that never finishes arriving gives its slot back.
   *
   * **201 with a per-file outcome array**, never one opaque error for the batch. A guest
   * who selected five photos and one screenshot of a PDF is told which one was refused
   * and why; 1.0 failed the whole request, and the guest re-picked six files on venue
   * Wi-Fi.
   */
  router.post(
    '/events/:eventSlug/photos',
    uploadRateLimiter,
    // The one route the rehearsal's guest may stand for itself on (spec 38).
    requireGuest(deps, { allowTest: true }),
    // The refusals the box answers with, counted (spec 44): after the guest is known, before anything can refuse.
    countUploadRefusals((eventId, metric) => {
      void usecases.recordEngagement({ eventId, metric, delta: 1 })
    }),
    uploadGuestRateLimiter,
    concurrencyLimiter,
    photoQueueGuard,
    bodyDeadline,
    diskSpaceGuard,
    multipartBody(uploads.array(PHOTOS_FIELD)),
    withGuest(async ({ event, guest }, req, res) => {
      // Absent when the request was not multipart at all, which to a guest is the same
      // thing as an empty picker.
      const files = Array.isArray(req.files) ? req.files : []
      if (files.length === 0) {
        // The contract makes `photos` a required part (1..maxFilesPerUpload). Answering
        // 201 with an empty result array would tell a guest whose picker silently
        // failed that their upload worked.
        sendError(res, DomainError.invalid('upload.noFiles'))
        return
      }

      const fields = uploadFields.parse(req.body)
      const testToken = testTokenHeader.parse(req.get('x-test-token'))

      const result = await usecases.uploadPhotos({
        eventId: event.id,
        author: { kind: 'guest', guestId: guest.id },
        // `declaredName` travels as metadata only, never as a path: the media store
        // addresses bytes by `(eventId, contentHash, variant)` and never sees a
        // client-chosen name. 1.0 built its storage path out of one.
        // Lazy: the use case reads each staged file when its turn comes and keeps nothing of it.
        files: files.map((file) => ({
          read: () => deps.stagedUploads.read(file.path),
          declaredName: file.originalname,
        })),
        // The rehearsal's key and whether this guest is the rehearsal's (spec 38): both or neither, the
        // use case decides. An absent header is no key; a header longer than any key is refused here.
        ...(testToken === undefined ? {} : { testToken }),
        ...(guest.isTest ? { authorIsTest: true } : {}),
        // Conditional rather than `caption: fields.caption`: under
        // `exactOptionalPropertyTypes` an absent field and an explicit `null` are
        // different intents, and only the second means "clear it".
        ...(fields.caption === undefined ? {} : { caption: fields.caption }),
        // The prompt the guest tapped, if any (roadmap §2.1). Cast here because this is
        // the boundary at which a parsed request becomes domain input; whether it names a
        // mission of **this** event is the use case's scoped lookup, and that refusal
        // lands before a single byte is decoded.
        ...(fields.missionId === undefined || fields.missionId === null
          ? {}
          : { missionId: asMissionId(fields.missionId) }),
        // "Je participe au défi" (spec 18): the id the phone chose. Whether it names this event's
        // running challenge is the use case's scoped lookup, and a miss only drops the tag.
        ...(fields.challengeId === undefined || fields.challengeId === null
          ? {}
          : { challengeId: asChallengeId(fields.challengeId) }),
      })

      // **Removed before the answer goes out**, as the clip route does: a client that has its 201
      // may look at the directory at once, and the `finally` below runs only after the response is
      // written. It stays as the backstop for the paths that never reach this line.
      await spool.sweep(req)

      sendResult(res, result, (response, value) => {
        sendJson(response, toUploadResponseDto(value), 201)
      })
    }, uploadGuest),
  )

  /**
   * "Mes photos" — this guest's own photos, **whatever the host decided**.
   *
   * Deliberately unfiltered by status. Being shown that a photo is awaiting moderation
   * beats wondering whether the upload worked: a guest who cannot tell sends it again,
   * and the host moderates it twice.
   */
  router.get(
    '/events/:eventSlug/photos/mine',
    requireGuest(deps),
    withGuest(async ({ event, guest }, _req, res) => {
      const result = await usecases.listGuestPhotos({ eventId: event.id, guestId: guest.id })

      sendResult(res, result, (response, page) => {
        const now = deps.clock.now()
        // Never cached. This is the one view a guest reloads to find out whether their
        // photo got through, and a proxy or a back-button serving it from a store would
        // show them the answer from before the host published it.
        response.setHeader('Cache-Control', 'no-store')
        const body: MyPhotosDto = {
          items: page.items.map((photo) =>
            toGuestPhotoDto({
              photo,
              slug: event.slug.value,
              canDelete: canGuestDelete(event, photo, guest, now),
              missionPrompt:
                photo.missionId === null
                  ? null
                  : (page.missionPrompts.get(photo.missionId) ?? null),
              revealed: page.revealed,
            }),
          ),
          // The upload rule's own answer (`Event.acceptsUploads`; in practice the status, a suspended client's guests never get here), so the
          // screen can say the evening is over instead of offering a form the server will refuse.
          acceptingUploads: event.acceptsUploads(),
          // Read per request, through the presenter the join uses. The join's copy is a snapshot,
          // and this is the one read the upload screen makes that can learn the host changed it.
          theme: toEventThemeDto(event.settings, event.slug.value),
          brand: toEventBrandDto(event.settings, event.slug.value),
          // The roll and the reveal gate (spec 23), from the same page and the same instant.
          shots: page.shots,
          reveal: revealView(page.event, page.now),
        }
        sendJson(response, body)
      })
    }),
  )

  /**
   * `GET /events/:eventSlug/missions/mine` — the guest's checklist (roadmap §2.1).
   *
   * The whole feature in one read, and one read is the requirement rather than an
   * optimisation: the screen that tells a guest there is something to do cannot be two
   * round trips on a saturated access point, and it is fetched before they have taken a
   * single photograph.
   *
   * `mine` rather than a query parameter, matching `photos/mine` beside it and for the
   * same reason: **whose** checklist it is comes from the device token and is never
   * something a caller may name. There is no route by which one guest can read another's.
   *
   * Empty for the overwhelming majority of events, which set no prompts — and the empty
   * array is what stops the upload screen rendering anything at all.
   */
  router.get(
    '/events/:eventSlug/missions/mine',
    requireGuest(deps),
    withGuest(async ({ event, guest }, _req, res) => {
      const result = await usecases.getGuestChecklist({ eventId: event.id, guestId: guest.id })

      sendResult(res, result, (response, checklist) => {
        // Never cached, for the reason "Mes photos" is not: this is the view a guest
        // reloads to find out whether their photograph counted, and a proxy or a back
        // button serving it from a store would show them the answer from before the host
        // published it.
        response.setHeader('Cache-Control', 'no-store')
        const dto: GuestMissionListResponseDto = {
          items: checklist.items.map(toGuestMissionDto),
          serverNowMs: checklist.serverNowMs,
          challenge: toGuestChallengeDto(checklist.challenge),
        }
        sendJson(response, dto)
      })
    }),
  )

  /**
   * A guest taking back a photo they regret.
   *
   * The rules — their own photo, still off the wall, inside the window, and only if the
   * host allows self-deletion at all — belong to `Photo.canBeDeletedBy` and the use
   * case. Pulling a photo off the wall mid-slideshow is the host's call, so a published
   * photo is refused here and moderated there.
   *
   * The shared path: a moderator of the event, or a caller with no guest cookie, defers to
   * `moderationRoutes`, which owns the same `DELETE` for a moderator (`deferToHostSurface`).
   *
   * The limiter is after that deferral, so a moderator's delete never spends a guest's
   * allowance, and ahead of `requireGuest` (HTTP-H-01).
   */
  router.delete(
    '/events/:eventSlug/photos/:photoId',
    deferToHostSurface(deps),
    guestWriteRateLimiter,
    requireGuest(deps),
    withGuest(async ({ event, guest }, req, res) => {
      const params = photoParams.parse(req.params)

      const result = await usecases.deletePhoto({
        eventId: event.id,
        photoId: asPhotoId(params.photoId),
        actor: actorFor(guest),
      })

      sendResultNoContent(res, result)
    }),
  )

  /**
   * The line projected under the photo. `null` clears it.
   *
   * Limited because each call is announced to every screen (`photo.captionChanged`) and
   * the token that makes it is free (HTTP-H-01).
   */
  router.patch(
    '/events/:eventSlug/photos/:photoId/caption',
    guestWriteRateLimiter,
    requireGuest(deps),
    withGuest(async ({ event, guest }, req, res) => {
      const params = photoParams.parse(req.params)
      const body = captionBody.parse(req.body)

      const result = await usecases.setPhotoCaption({
        eventId: event.id,
        photoId: asPhotoId(params.photoId),
        actor: actorFor(guest),
        caption: body.caption,
      })

      sendResultNoContent(res, result)
    }),
  )

  /**
   * A guest correcting the name their photos are signed with - their own, and nobody else's.
   *
   * The name is projected in front of a room, so `requireGuest` is the whole authorization
   * decision and it is a narrow one: the token must name **this** event (`404 event.notFound`,
   * as for an event that is not there, otherwise) and a guest the host revoked is refused (`403 guest.revoked`). Who is being
   * renamed is then compared **by the use case** with who the token names: the acting guest
   * comes from the verified token and the target from the path, and a different target is
   * `403 auth.forbidden` before any row is read, so the route cannot be used to learn which
   * guest ids exist. Then the use case asks the rule an upload is held to, `acceptsUploads()`, and
   * a closed or archived event is `409 event.notAcceptingUploads`: the name is printed on its wall,
   * unmoderated. A host or moderator has no guest cookie here and is a `401`: this is not
   * the host surface, and a host editing a guest's name is not a feature.
   *
   * Limited with the guest's other writes (HTTP-H-01): the token is free.
   */
  router.patch(
    '/events/:eventSlug/guests/:guestId',
    guestWriteRateLimiter,
    requireGuest(deps),
    withGuest(async ({ event, guest }, req, res) => {
      const params = guestParams.parse(req.params)
      const body = renameGuestBody.parse(req.body)

      const result = await usecases.renameGuest({
        eventId: event.id,
        actingGuestId: guest.id,
        guestId: asGuestId(params.guestId),
        displayName: body.displayName,
      })

      sendResult(res, result, (response, renamed) => {
        response.setHeader('Cache-Control', 'no-store')
        sendJson(response, toRenamedGuestDto(renamed))
      })
    }),
  )

  /**
   * "Delete everything I sent" (roadmap §5.2): the guest's photographs, clips, reactions,
   * captions and display name at this event, whatever their moderation state and whatever the
   * host's self-delete setting. Irreversible, so the phone asks first; the server asks nothing.
   *
   * The path names no guest: it is always the one the token proves, so there is no id to tamper
   * with and no other guest to refuse. On success the guest row is gone, so the cookie is cleared in the same response:
   * the phone does not keep presenting a token the server would answer `401 guestToken.malformed`.
   */
  router.delete(
    '/events/:eventSlug/guests/me',
    guestWriteRateLimiter,
    // A revoked guest may erase what they sent: the host's decision about them does not remove that
    // right, and nothing else on this router accepts their token.
    requireGuest(deps, { allowRevoked: true }),
    withGuest(async ({ event, guest }, _req, res) => {
      const result = await usecases.eraseGuestContribution({
        eventId: event.id,
        guestId: guest.id,
      })

      sendResult(res, result, (response, erased) => {
        response.setHeader('Cache-Control', 'no-store')
        response.clearCookie(GUEST_COOKIE, {
          httpOnly: true,
          sameSite: 'lax',
          secure: deps.config.secureCookie,
          path: '/',
        })
        const dto: ErasedContributionDto = {
          photos: erased.photos,
          clips: erased.clips,
          messages: erased.messages,
        }
        sendJson(response, dto)
      })
    }),
  )

  /**
   * A guest keeping a photograph from the feed (spec 24): `display`, as an attachment, one at a time.
   *
   * **Here and not in `mediaRoutes`**, and the placement is a control. `server.ts` mounts this
   * router before `mediaRoutes`, whose `/events/:eventSlug/photos/:photoId/:variant` would otherwise
   * catch `save` as a rendition name and answer 400; the order is the mount's, not this file's, and a
   * named test holds it. It is also the reason for the route being its own: it is reserved to
   * guests (`requireGuest`), it applies the host's switch, and it has bounds of its own.
   *
   * The identity is the guest's cookie, never a signed address (a signature is a bearer anyone could
   * paste, and would outlive a revocation): `requireGuest` reads the guest row on every request, so
   * a revoked guest stops at once. `requireGuest` ignores the event's lifecycle, so the use case
   * checks it. Three bounds, in the order a request meets them: the address and event before any
   * token is checked, the guest right after, then how many may be open at once (counted per guest,
   * never per address, because a room shares an address).
   *
   * The server keeps nothing: no row of who saved what, no file, no cache (`no-store`). `Range` is
   * honoured because a phone's download manager resumes with it, and a descriptor is opened only
   * once the whole decision is made, as on the media route.
   */
  router.get(
    '/events/:eventSlug/photos/:photoId/save',
    saveAddressRateLimiter,
    requireGuest(deps),
    saveGuestRateLimiter,
    saveOpenLimiter,
    withGuest(async ({ event }, req, res) => {
      const params = photoParams.parse(req.params)

      const result = await usecases.saveGuestPhoto({
        eventId: event.id,
        photoId: asPhotoId(params.photoId),
      })
      if (!result.ok) return sendError(res, result.error)
      const saved = result.value

      res.setHeader('X-Content-Type-Options', 'nosniff')

      await serveRanged(req, res, saved, {
        contentType: saved.contentType,
        // Not content-addressed for the cache's sake here: a removed photograph must answer 404 on
        // the next request, so no copy of this response may be served in its place.
        cacheControl: 'private, no-store',
        // The name is the server's (`<slug>-<short digest>.jpg`), a validated slug and hex, so it
        // carries neither a quote nor a line break into the header.
        contentDisposition: `attachment; filename="${saved.fileName}"`,
        etag: `"${saved.contentHash.value}-${saved.variant}"`,
        refusalCacheControl: 'no-store',
        failureMessage: 'guest photo save failed mid-stream',
      })
    }),
  )

  /**
   * A badge tapped while the photo is on the wall.
   *
   * Three controls, coarse to fine: a flood ceiling per IP and event, dropped before it costs a
   * token check; the per-guest limiter right after `requireGuest`; and the domain's own budget.
   * They exist because each reaction fans out to every browser holding the wall open.
   */
  router.post(
    '/events/:eventSlug/photos/:photoId/reactions',
    reactionLimiter(deps.config.rateLimits.reactionPerIpPerMinute),
    requireGuest(deps),
    reactionGuestLimiter(deps.config.rateLimits.reactionPerMinute),
    withGuest(async ({ event, guest }, req, res) => {
      const params = photoParams.parse(req.params)
      const body = reactionBody.parse(req.body)

      const result = await usecases.reactToPhoto({
        eventId: event.id,
        photoId: asPhotoId(params.photoId),
        guestId: guest.id,
        kind: body.kind,
      })

      sendResultNoContent(res, result)
    }),
  )

  /**
   * Withdrawing one's own reaction.
   *
   * "Only their own" is a property of the lookup, not a check: the row is addressed by
   * `(eventId, photoId, guestId, kind)`, so another guest's reaction is not forbidden —
   * it is simply not there, and the caller learns nothing about whether it exists.
   */
  router.delete(
    '/events/:eventSlug/photos/:photoId/reactions/:kind',
    guestWriteRateLimiter,
    requireGuest(deps),
    withGuest(async ({ event, guest }, req, res) => {
      const params = reactionParams.parse(req.params)

      const result = await usecases.withdrawReaction({
        eventId: event.id,
        photoId: asPhotoId(params.photoId),
        guestId: guest.id,
        kind: params.kind,
      })

      sendResultNoContent(res, result)
    }),
  )

  /**
   * The counts under one photo, plus which of them this phone already sent.
   *
   * Every kind is always present and zeroed — the domain's `tally` guarantees it — so
   * the client never renders `NaN` for a kind nobody tapped.
   */
  router.get(
    '/events/:eventSlug/photos/:photoId/reactions',
    requireGuest(deps),
    withGuest(async ({ event, guest }, req, res) => {
      const params = photoParams.parse(req.params)

      const result = await usecases.getPhotoReactions({
        eventId: event.id,
        photoId: asPhotoId(params.photoId),
        guestId: guest.id,
      })

      sendResult(res, result, (response, view) => {
        // A count is stale the instant it is read; the wall and the phone both recount
        // on the next SSE signal.
        response.setHeader('Cache-Control', 'no-store')
        sendJson(response, toReactionsDto(view))
      })
    }),
  )

  return router
}
