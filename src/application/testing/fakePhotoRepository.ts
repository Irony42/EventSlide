import type { AutoFocal } from '../../domain/photos/autoFocal'
import { photoRefusalFor } from '../../domain/events/admission'
import { Photo, type PhotoReview } from '../../domain/photos/photo'
import type { PhotoStatus } from '../../domain/photos/photoStatus'
import type { ContentHash } from '../../domain/photos/contentHash'
import type {
  ClientId,
  ClipJobId,
  EventId,
  GuestId,
  MissionId,
  PhotoId,
} from '../../domain/shared/ids'
import type { StagedByteSource } from '../ports/clipJobRepository'
import type { ReelByteSource } from '../ports/reelRepository'
import type { ClientEventSource } from './fakeClientRepository'
import type { GuestPhotoSource } from './fakeGuestRepository'
import type {
  PhotoAdmission,
  PhotoAdmissionLimits,
  PhotoLocation,
  PhotoPage,
  PhotoQuery,
  AwaitingAutoFocal,
  PhotoRepository,
  PhotoStatusCounts,
} from '../ports/photoRepository'
import { compareIds } from './ordering'
import { DomainError } from '../../domain/shared/errors'

/**
 * In-memory `PhotoRepository`, behaving the way the SQLite adapter must.
 *
 * Three properties are load-bearing, and each of them is a defect this codebase has
 * already paid for once:
 *
 * 1. **Rows are keyed by `${eventId}:${photoId}`.** A stub keyed by photo id alone
 *    would answer a cross-event read with the photo, and every tenant-isolation test
 *    in the suite would pass while the product leaked. The composite key makes the
 *    wrong event genuinely miss.
 * 2. **`(eventId, contentHash)` is unique**, as `idx_photos_event_hash` makes it. A
 *    save that would duplicate rejects, so the "double-tapped Envoyer" path is
 *    exercised against a repository that behaves like the real one.
 * 3. **One total order: `createdAt` descending, then id descending**, as the adapter's
 *    `ORDER BY created_at DESC, id DESC` has it. Both keys run the same way, and the keyset
 *    cursor is the same pair. Without the id tie-break two projectors reading the same
 *    event can disagree about what comes next, which is 1.0's per-browser slideshow index
 *    in a new costume.
 */

const newestFirst = (left: Photo, right: Photo): number =>
  right.createdAt.getTime() - left.createdAt.getTime() || compareIds(right.id, left.id)

interface Cursor {
  readonly createdAt: number
  readonly id: string
}

/**
 * `<epoch millis>:<photo id>` — opaque to the caller, and enough to resume a
 * `(createdAt DESC, id DESC)` scan without an offset. Offset paging would skip or
 * repeat a photo as guests keep uploading during a scroll.
 */
const oldestFirst = (left: Photo, right: Photo): number => newestFirst(right, left)

const encodeCursor = (photo: Photo): string => `${photo.createdAt.getTime()}:${photo.id}`

const decodeCursor = (raw: string): Cursor | null => {
  const separator = raw.indexOf(':')
  if (separator <= 0 || separator === raw.length - 1) return null
  const createdAt = Number(raw.slice(0, separator))
  if (!Number.isInteger(createdAt)) return null
  return { createdAt, id: raw.slice(separator + 1) }
}

/**
 * Strictly after the cursor in `createdAt DESC, id DESC` order: older, or the same instant
 * with a **smaller** id — the SQLite adapter's `created_at < ? OR (created_at = ? AND id < ?)`.
 * A tied photo whose id is larger than the cursor's sorts *before* it and was already
 * served, so comparing the other way round repeats the first page's rows and skips the last.
 */
const isAfterCursor = (photo: Photo, cursor: Cursor): boolean => {
  const createdAt = photo.createdAt.getTime()
  if (createdAt !== cursor.createdAt) return createdAt < cursor.createdAt
  return compareIds(photo.id, cursor.id) < 0
}

/** Strictly after the cursor in `createdAt ASC, id ASC` order. */
const isAfterCursorAscending = (photo: Photo, cursor: Cursor): boolean => {
  const createdAt = photo.createdAt.getTime()
  if (createdAt !== cursor.createdAt) return createdAt > cursor.createdAt
  return compareIds(photo.id, cursor.id) > 0
}

const requirePositive = (limit: number, method: string): void => {
  if (!Number.isInteger(limit) || limit < 1) {
    // A `LIMIT 0` would return an empty page with no cursor, so a paging bug would
    // read as "the album ended" instead of failing.
    throw new Error(`PhotoRepository.${method} requires a positive integer limit, got ${limit}`)
  }
}

const ZERO_COUNTS: PhotoStatusCounts = { pending: 0, published: 0, rejected: 0, hidden: 0 }

const key = (eventId: EventId, photoId: PhotoId): string => `${eventId}:${photoId}`

const findHashClash = (rows: ReadonlyMap<string, Photo>, photo: Photo): PhotoId | null => {
  // The unique index is partial (`is_test = 0`, migration 045): the rehearsal's photograph can share
  // its bytes with a real one, and two real ones still cannot.
  if (photo.isTest) return null
  for (const row of rows.values()) {
    if (row.eventId !== photo.eventId) continue
    if (row.isTest) continue
    if (row.id === photo.id) continue
    if (row.contentHash.equals(photo.contentHash)) return row.id
  }
  return null
}

const insertInto = (rows: Map<string, Photo>, photo: Photo): void => {
  const clash = findHashClash(rows, photo)
  if (clash !== null) {
    // The message mirrors better-sqlite3's, so a test asserting a rejection reads the
    // same way against either implementation.
    throw new Error(
      `UNIQUE constraint failed: photos.event_id, photos.content_hash ` +
        `(${photo.eventId}/${photo.contentHash.value} already held by ${clash})`,
    )
  }
  rows.set(key(photo.eventId, photo.id), photo)
}

export class FakePhotoRepository implements PhotoRepository, GuestPhotoSource {
  private readonly rows = new Map<string, Photo>()

  /**
   * Seed fixtures. Enforces the same uniqueness `save` does: a fixture that duplicates
   * a content hash inside one event is a broken fixture, and letting it through would
   * make the test that follows prove nothing.
   */
  seed(...photos: readonly Photo[]): this {
    for (const photo of photos) insertInto(this.rows, photo)
    return this
  }

  /** The photographs the operator took down, by row key, with the instant (`taken_down_at`). */
  private readonly takenDown = new Map<string, Date>()

  /** Every row of the event, **taken-down ones included**: what the byte sums and the sweeps read. */
  private forEvent(eventId: EventId): Photo[] {
    return [...this.rows.values()].filter((photo) => photo.eventId === eventId)
  }

  /** The rows a read may serve: `taken_down_at IS NULL`, as the adapter's reads say. */
  private visibleOf(eventId: EventId): Photo[] {
    return this.forEvent(eventId).filter((photo) => !this.takenDown.has(key(eventId, photo.id)))
  }

  /** What every reader sees by default: the rehearsal's photograph is not in it (spec 38). */
  private realOf(eventId: EventId): Photo[] {
    return this.visibleOf(eventId).filter((photo) => !photo.isTest)
  }

  /**
   * Every photograph of one event, unordered. **Test infrastructure, not a port method.**
   *
   * `FakeMissionRepository` derives a mission's progress from it, the way the SQLite
   * adapter derives it from a grouped scan of `idx_photos_event_mission`. Missions live
   * in a second table in the real schema and in a second fake here, and this is the seam
   * between them — the same arrangement `chargeStagedBytesFrom` below makes for the
   * quota's clip half, and for the same reason: two fakes each owning half of one
   * question must not each invent their own answer.
   */
  ofEvent(eventId: EventId): readonly Photo[] {
    return this.visibleOf(eventId)
  }

  /**
   * What `ON DELETE SET NULL` does when a mission is deleted. **Test infrastructure.**
   *
   * In SQLite the foreign key does this inside the same statement as the delete; here
   * `FakeMissionRepository.delete` calls it. Without it the fake would keep answering a
   * deleted mission's progress from photographs the real database had already unfiled —
   * and a fake that outlives the row it points at is exactly the drift the shared
   * contract suite exists to catch.
   */
  unfileMission(eventId: EventId, missionId: MissionId): void {
    for (const photo of this.forEvent(eventId)) {
      if (photo.missionId !== missionId) continue
      this.rows.set(key(eventId, photo.id), Photo.restore({ ...photo.toProps(), missionId: null }))
    }
  }

  async findById(
    eventId: EventId,
    photoId: PhotoId,
    options: { readonly includeTest?: boolean } = {},
  ): Promise<Photo | null> {
    if (this.takenDown.has(key(eventId, photoId))) return null
    const found = this.rows.get(key(eventId, photoId)) ?? null
    return found !== null && found.isTest && options.includeTest !== true ? null : found
  }

  async listTestPhotos(eventId: EventId): Promise<readonly Photo[]> {
    return this.forEvent(eventId).filter((photo) => photo.isTest)
  }

  async listEventsHoldingTest(): Promise<readonly EventId[]> {
    return [
      ...new Set([...this.rows.values()].filter((photo) => photo.isTest).map((p) => p.eventId)),
    ]
  }

  async locate(photoId: PhotoId): Promise<PhotoLocation | null> {
    const row = [...this.rows.values()].find((photo) => photo.id === photoId)
    if (row === undefined) return null
    return {
      eventId: row.eventId,
      takenDownAt: this.takenDown.get(key(row.eventId, row.id)) ?? null,
    }
  }

  async countTakenDownBy(eventId: EventId, guestId: GuestId): Promise<number> {
    return this.forEvent(eventId).filter(
      (photo) =>
        !photo.isTest &&
        this.takenDown.has(key(eventId, photo.id)) &&
        this.matchesAuthor(photo, guestId),
    ).length
  }

  async setTakenDown(eventId: EventId, photoId: PhotoId, at: Date | null): Promise<void> {
    const rowKey = key(eventId, photoId)
    if (!this.rows.has(rowKey)) return
    if (at === null) this.takenDown.delete(rowKey)
    else this.takenDown.set(rowKey, at)
  }

  async findByContentHash(eventId: EventId, hash: ContentHash): Promise<Photo | null> {
    return (
      this.forEvent(eventId).find((photo) => !photo.isTest && photo.contentHash.equals(hash)) ??
      null
    )
  }

  async findIdsReferencing(eventId: EventId, hash: ContentHash): Promise<readonly PhotoId[]> {
    // `storageHashes` is the entity's own answer to "which files does this row own", so
    // the poster is included here for exactly the reason it is included there, and a
    // future facet with a third file needs no change on this line.
    return this.forEvent(eventId)
      .filter((photo) => photo.storageHashes.some((held) => held.equals(hash)))
      .map((photo) => photo.id)
  }

  async listReferencedDigests(eventId: EventId): Promise<ReadonlySet<string>> {
    // `storageHashes` again, for the same reason `findIdsReferencing` uses it: the entity
    // is the one thing that knows which files a row owns.
    const digests = new Set<string>()
    for (const photo of this.forEvent(eventId)) {
      for (const hash of photo.storageHashes) digests.add(hash.value)
    }
    return digests
  }

  async list(eventId: EventId, query: PhotoQuery = {}): Promise<PhotoPage> {
    const cursor = query.cursor === undefined ? null : decodeCursor(query.cursor)
    if (query.cursor !== undefined && cursor === null) {
      // Silently restarting from page one would hide a paging bug behind an album that
      // simply repeats itself forever.
      throw DomainError.invalid('request.invalid', { fields: 'cursor' })
    }
    if (query.limit !== undefined) requirePositive(query.limit, 'list')

    if (query.recentlyDecided === true && cursor !== null) {
      throw new Error('PhotoRepository.list: a recentlyDecided listing cannot be paged by cursor')
    }
    const decidedAt = (photo: Photo): number => (photo.review?.at ?? photo.createdAt).getTime()
    const ascending = query.order === 'asc' || query.oldestFirst === true
    const tests = query.tests ?? 'exclude'
    const matching = this.visibleOf(eventId)
      .filter((photo) => (photo.isTest ? tests !== 'exclude' : tests !== 'only'))
      .filter((photo) => query.statuses === undefined || query.statuses.includes(photo.status))
      .filter((photo) => this.matchesAuthor(photo, query.authoredBy))
      .filter((photo) => query.until === undefined || photo.createdAt <= query.until)
      .filter(
        (photo) =>
          query.highlightedOnly !== true || (photo.isHighlighted && photo.status === 'published'),
      )
      .filter(
        (photo) =>
          cursor === null ||
          (ascending ? isAfterCursorAscending(photo, cursor) : isAfterCursor(photo, cursor)),
      )
      .sort(
        query.recentlyDecided === true
          ? (left, right) => decidedAt(right) - decidedAt(left) || compareIds(right.id, left.id)
          : ascending
            ? oldestFirst
            : newestFirst,
      )

    if (query.limit === undefined) return { items: matching, nextCursor: null }

    const items = matching.slice(0, query.limit)
    const last = items.at(-1)
    const exhausted = items.length === matching.length
    return {
      items,
      nextCursor: last === undefined || exhausted ? null : encodeCursor(last),
    }
  }

  private matchesAuthor(photo: Photo, guestId: GuestId | undefined): boolean {
    if (guestId === undefined) return true
    return photo.author.kind === 'guest' && photo.author.guestId === guestId
  }

  async countPublishedPhotosSince(
    eventId: EventId,
    since: { readonly sent: Date; readonly approved: Date },
  ): Promise<number> {
    return this.realOf(eventId).filter(
      (photo) =>
        photo.status === 'published' &&
        photo.kind === 'photo' &&
        (photo.createdAt.getTime() > since.sent.getTime() ||
          (photo.review !== null && photo.review.at.getTime() > since.approved.getTime())),
    ).length
  }

  async countPublishedPhotos(eventId: EventId): Promise<number> {
    return this.realOf(eventId).filter(
      (photo) => photo.status === 'published' && photo.kind === 'photo',
    ).length
  }

  async countsByStatus(eventId: EventId): Promise<PhotoStatusCounts> {
    const counts = { ...ZERO_COUNTS }
    for (const photo of this.realOf(eventId)) counts[photo.status] += 1
    return counts
  }

  /**
   * Bytes this event is charged that are **not** photo rows: the transcode queue's
   * staged sources.
   *
   * The SQLite adapter reads them from `clip_jobs` inside the same statement as its
   * `SUM(byte_size)`, because the quota is "bytes on the disk for this event" and a
   * clip waiting to be transcoded is on the disk. This fake cannot reach a second table
   * on its own, so a test that is about clips wires the clip repository in here — which
   * is what keeps the two implementations answering the same number.
   *
   * A test that is only about photographs leaves it alone and charges nothing extra,
   * which is exactly what an event with no clips is charged.
   */
  private staged: StagedByteSource | null = null

  chargeStagedBytesFrom(source: StagedByteSource): this {
    this.staged = source
    return this
  }

  /** The event's highlight reel file, charged like a staged source (spec 08). */
  private reels: ReelByteSource | null = null

  chargeReelBytesFrom(source: ReelByteSource): this {
    this.reels = source
    return this
  }

  private async stagedBytes(eventId: EventId, crediting?: ClipJobId): Promise<number> {
    const reel = this.reels === null ? 0 : await this.reels.reelBytes(eventId)
    if (this.staged === null) return reel
    const total = (await this.staged.stagedBytes(eventId)) + reel
    if (crediting === undefined) return total
    // The mirror of the adapter subtracting the job inside its own SQL.
    return total - (await this.staged.stagedBytesOf(eventId, crediting))
  }

  /**
   * Which events belong to a client — the link `events.client_id` is in SQLite, and which
   * this fake cannot see on its own, any more than it can see `clip_jobs`. A test about a
   * client's byte ceiling hands it the clients fake; a test about photographs alone leaves
   * it alone, and a ceiling asked of it then **throws** rather than pass against a client
   * with no events.
   */
  private clientEvents: ClientEventSource | null = null

  chargeClientBytesFrom(source: ClientEventSource): this {
    this.clientEvents = source
    return this
  }

  private eventsOfClient(clientId: ClientId): readonly EventId[] {
    if (this.clientEvents === null) {
      throw new Error(
        'FakePhotoRepository: a client byte ceiling needs chargeClientBytesFrom(clients), or it would be judged against a client with no events',
      )
    }
    return this.clientEvents.eventsOf(clientId)
  }

  /**
   * The staged half of a client's total: every event's queue, with the replaced job credited
   * in the one event that holds it. Read with the `await`s up front, so the synchronous
   * snapshot that follows has no suspension point in it.
   */
  private async stagedBytesOfClient(clientId: ClientId, crediting?: ClipJobId): Promise<number> {
    const perEvent = await Promise.all(
      this.eventsOfClient(clientId).map((eventId) => this.stagedBytes(eventId, crediting)),
    )
    return perEvent.reduce((total, bytes) => total + bytes, 0)
  }

  /**
   * The photographs' half of the total, on its own.
   *
   * What `FakeClipJobRepository.stage` asks for, and the reason it is separate: staging
   * a clip has to re-read the *queue's* half after its one `await`, so it needs the half
   * that no clip upload can change apart from the half that every clip upload changes.
   */
  async photoBytes(eventId: EventId): Promise<number> {
    return this.forEvent(eventId)
      .filter((photo) => !photo.isTest)
      .reduce((total, photo) => total + photo.byteSize, 0)
  }

  async totalBytes(eventId: EventId): Promise<number> {
    return (await this.photoBytes(eventId)) + (await this.stagedBytes(eventId))
  }

  async clientTotalBytes(clientId: ClientId): Promise<number> {
    const events = new Set<EventId>(this.eventsOfClient(clientId))
    const photoBytes = [...this.rows.values()]
      .filter((photo) => events.has(photo.eventId) && !photo.isTest)
      .reduce((total, photo) => total + photo.byteSize, 0)
    return photoBytes + (await this.stagedBytesOfClient(clientId))
  }

  async countByAuthor(eventId: EventId, guestId: GuestId): Promise<number> {
    // The author's cap counts every row, taken-down ones included, as the adapter's does.
    return this.forEvent(eventId).filter(
      (photo) => !photo.isTest && this.matchesAuthor(photo, guestId),
    ).length
  }

  /**
   * How many rows of one event a guest authored, synchronously, whatever their status and
   * whether a still or a clip — what `countByAuthor` answers and what `FakeGuestRepository`
   * derives `photoCount` from. **Test infrastructure, not a port method.**
   */
  authoredBy(eventId: EventId, guestId: GuestId): number {
    return this.realOf(eventId).filter((photo) => this.matchesAuthor(photo, guestId)).length
  }

  /**
   * What `photos.author_guest_id … ON DELETE CASCADE` does when a guest is erased: their
   * photographs go with them. `FakeGuestRepository.delete` calls it. **Test infrastructure.**
   */
  deleteAuthoredBy(eventId: EventId, guestId: GuestId): void {
    for (const photo of this.forEvent(eventId)) {
      if (this.matchesAuthor(photo, guestId)) this.rows.delete(key(photo.eventId, photo.id))
    }
  }

  async save(photo: Photo): Promise<void> {
    // The star is the stored row's, never the aggregate's (a stale read must not erase one),
    // and it does not outlive `published`.
    const stored = this.rows.get(key(photo.eventId, photo.id))
    const star = photo.status === 'published' ? (stored?.highlightedAt ?? null) : null
    // The point of interest is the stored row's too (spec 53, P2); only a new row brings its own.
    const autoFocal = stored === undefined ? photo.autoFocal : stored.autoFocal
    insertInto(this.rows, Photo.restore({ ...photo.toProps(), highlightedAt: star, autoFocal }))
  }

  async setAutoFocal(eventId: EventId, photoId: PhotoId, point: AutoFocal): Promise<void> {
    const photo = this.rows.get(key(eventId, photoId))
    if (photo === undefined) return
    this.rows.set(key(eventId, photoId), Photo.restore({ ...photo.toProps(), autoFocal: point }))
  }

  async listAwaitingAutoFocal(eventId: EventId): Promise<readonly AwaitingAutoFocal[]> {
    return this.forEvent(eventId)
      .filter((photo) => photo.autoFocal === null && photo.kind === 'photo' && !photo.isTest)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : 1))
      .map((photo) => ({ id: photo.id, contentHash: photo.contentHash }))
  }

  async listEventsAwaitingAutoFocal(): Promise<readonly EventId[]> {
    return [
      ...new Set(
        [...this.rows.values()]
          .filter((photo) => photo.autoFocal === null && photo.kind === 'photo' && !photo.isTest)
          .map((photo) => photo.eventId),
      ),
    ]
  }

  async setHighlighted(eventId: EventId, photoId: PhotoId, at: Date | null): Promise<boolean> {
    const rowKey = key(eventId, photoId)
    const photo = this.rows.get(rowKey)
    if (photo === undefined || this.takenDown.has(rowKey)) return false
    if (at !== null && photo.status !== 'published') return false
    this.rows.set(
      rowKey,
      Photo.restore({
        ...photo.toProps(),
        highlightedAt: at === null ? null : (photo.highlightedAt ?? at),
      }),
    )
    return true
  }

  async countHighlighted(eventId: EventId): Promise<number> {
    return this.realOf(eventId).filter(
      (photo) => photo.isHighlighted && photo.status === 'published',
    ).length
  }

  /**
   * The upload batch: count, sum, decide and insert, with nothing able to interleave.
   *
   * The adapter gets that from one SQLite transaction. Here it comes from the method
   * body containing no `await` at all — an `await` between the totals and the inserts is
   * exactly the defect this method exists to remove, and it was real: the use case used
   * to read the byte total before it rendered the batch, so two guests uploading at the
   * same moment both passed the same check.
   *
   * All or nothing on a rejection, as the adapter's transaction is: a duplicate content
   * hash anywhere in the batch leaves the repository untouched. Duplicates *within* the
   * batch count too, because the unique index does not care that two conflicting rows
   * arrived together. A refusal by a *limit* is not a rejection — it is a verdict, and
   * the photos that did fit are still written.
   */
  async saveManyWithinLimits(
    eventId: EventId,
    photos: readonly Photo[],
    limits: PhotoAdmissionLimits,
  ): Promise<readonly PhotoAdmission[]> {
    // **The only `await`s in this method — the queue's half of the event's total, and of the
    // client's — and they are deliberately the first statements.**
    // better-sqlite3 is synchronous, so the adapter's transaction cannot interleave; the
    // fake earns the same property by having no suspension point between the snapshot
    // below and the last write. Reading the queue after the snapshot instead would hand
    // a second concurrent call a stale view of `rows`, and the quota would be beatable
    // by the number of requests in flight — which is the defect these tests exist for.
    //
    // `replacesStagedClip` is credited here rather than subtracted afterwards, for the
    // same reason: the worker's own job is still `running` while its output is inserted,
    // and the source it became must not be charged twice.
    const stagedClipBytes = await this.stagedBytes(eventId, limits.replacesStagedClip)
    const clientBytes = limits.clientBytes ?? null
    // The client's queue, likewise read up front: two leading awaits, and nothing between the
    // last of them and the final write.
    const clientStagedBytes =
      clientBytes === null
        ? 0
        : await this.stagedBytesOfClient(clientBytes.clientId, limits.replacesStagedClip)
    const clientEvents = new Set<EventId>(
      clientBytes === null ? [] : this.eventsOfClient(clientBytes.clientId),
    )

    const staged = new Map(this.rows)
    const forEventIn = (rows: ReadonlyMap<string, Photo>): Photo[] =>
      [...rows.values()].filter((photo) => photo.eventId === eventId)

    let usedBytes =
      forEventIn(staged)
        .filter((photo) => !photo.isTest)
        .reduce((total, photo) => total + photo.byteSize, 0) + stagedClipBytes
    let clientUsedBytes =
      [...staged.values()]
        .filter((photo) => clientEvents.has(photo.eventId) && !photo.isTest)
        .reduce((total, photo) => total + photo.byteSize, 0) + clientStagedBytes
    const authored = new Map<string, number>()
    const alreadyBy = (guestId: GuestId): number => {
      const known = authored.get(guestId)
      if (known !== undefined) return known

      const counted = forEventIn(staged).filter(
        (photo) =>
          !photo.isTest && photo.author.kind === 'guest' && photo.author.guestId === guestId,
      ).length
      authored.set(guestId, counted)
      return counted
    }

    const verdicts: PhotoAdmission[] = []
    for (const photo of photos) {
      const author = photo.author
      const guestId = author.kind === 'guest' ? author.guestId : null

      // The decision is the domain's, shared with the adapter: the author's cap, then the
      // event's quota, then the client's ceiling. This loop only brings the sums.
      const refusal = photoRefusalFor(
        { byteSize: photo.byteSize, heldByAuthor: guestId === null ? null : alreadyBy(guestId) },
        limits.maxPhotosPerGuest,
        { quotaBytes: limits.quotaBytes, usedBytes },
        clientBytes === null
          ? null
          : { maxBytes: clientBytes.maxBytes, usedBytes: clientUsedBytes },
      )
      if (refusal !== null) {
        verdicts.push({ photoId: photo.id, refusal })
        continue
      }

      // Insert only, as the adapter's statement is: ingest mints a fresh id per file, so
      // an id already stored is a bug rather than an update, and the mapper's
      // `INSERT OR REPLACE` twin would take the photo's reactions down with it.
      if (staged.has(key(eventId, photo.id))) {
        throw new Error(`UNIQUE constraint failed: photos.id (${photo.id} is already stored)`)
      }
      insertInto(staged, photo)
      usedBytes += photo.byteSize
      clientUsedBytes += photo.byteSize
      if (guestId !== null) authored.set(guestId, alreadyBy(guestId) + 1)
      verdicts.push({ photoId: photo.id, refusal: null })
    }

    this.rows.clear()
    for (const [rowKey, photo] of staged) this.rows.set(rowKey, photo)
    return verdicts
  }

  async delete(eventId: EventId, photoId: PhotoId): Promise<void> {
    this.rows.delete(key(eventId, photoId))
  }

  /**
   * Returns only the photos whose status actually moved.
   *
   * A photo already in the target status is skipped rather than re-stamped, so the use
   * case announces exactly what changed and the console's undo covers exactly that. An
   * illegal transition is skipped for the same reason: a bulk publish over a mixed
   * selection is a partial success, not a failure.
   *
   * The order of the returned ids is not part of the contract — `RETURNING` follows
   * storage order, not the caller's list.
   */
  async updateStatuses(
    eventId: EventId,
    photoIds: readonly PhotoId[],
    status: PhotoStatus,
    review: PhotoReview,
  ): Promise<readonly PhotoId[]> {
    const changed: PhotoId[] = []
    for (const photoId of photoIds) {
      const photo = this.rows.get(key(eventId, photoId))
      // A photograph the operator took down is not there for a host to move, as for every read.
      if (photo === undefined || photo.status === status) continue
      if (this.takenDown.has(key(eventId, photoId))) continue

      const moved = photo.transitionTo(status, review, review.at)
      if (!moved.ok) continue

      this.rows.set(key(eventId, photoId), moved.value)
      changed.push(photoId)
    }
    return changed
  }
}
