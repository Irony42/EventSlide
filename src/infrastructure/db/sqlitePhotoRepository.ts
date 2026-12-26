import type { AutoFocal } from '../../domain/photos/autoFocal'
import type {
  PhotoAdmission,
  PhotoAdmissionLimits,
  PhotoLocation,
  PhotoPage,
  PhotoQuery,
  AwaitingAutoFocal,
  PhotoRepository,
  PhotoStatusCounts,
} from '../../application/ports/photoRepository'
import { photoRefusalFor } from '../../domain/events/admission'
import { ClipDuration } from '../../domain/clips/clipDuration'
import { Caption } from '../../domain/photos/caption'
import { ContentHash } from '../../domain/photos/contentHash'
import { Dimensions } from '../../domain/photos/dimensions'
import type { MediaKind } from '../../domain/photos/mediaKind'
import {
  Photo,
  STILL,
  type PhotoAuthor,
  type PhotoFacet,
  type PhotoReview,
} from '../../domain/photos/photo'
import { canTransition, type PhotoStatus } from '../../domain/photos/photoStatus'
import { DomainError } from '../../domain/shared/errors'
import {
  asEventId,
  asGuestId,
  asChallengeId,
  asMissionId,
  asPhotoId,
  asUserId,
  type ClientId,
  type EventId,
  type GuestId,
  type PhotoId,
} from '../../domain/shared/ids'
import type { Result } from '../../domain/shared/result'
import { clientHoldingBytesSum, eventHoldingBytesSum } from './clipJobStatusSql'
import type { Db } from './connection'
import { fromIsoText, fromNullableIsoText, toIsoText } from './rowMapping'

/**
 * `PhotoRepository` over SQLite.
 *
 * Three properties of this adapter are load-bearing, and each of them is a 1.0 defect
 * paid for once already:
 *
 * 1. **Every statement filters on `event_id`.** Tenant isolation in this product *is*
 *    "was the event id part of the query". There is no statement here that can be run
 *    without one.
 * 2. **A multi-file upload is one transaction, and the quota is counted inside it.**
 *    1.0 fired one insert per file through `Promise.all`, so a duplicate in the fifth
 *    file left four rows committed and the guest with no way to tell which of their
 *    photos landed. 2.0 then read the byte total *before* the batch was rendered, which
 *    made the quota beatable by two guests uploading at the same moment; the sum and the
 *    inserts now sit in the same transaction.
 * 3. **Paging is keyset, never `OFFSET`.** Guests keep uploading while a host scrolls
 *    the queue, and an offset shifts under them — which shows one photo twice and
 *    skips another entirely.
 */

/** Selected everywhere a whole photo is hydrated, so one mapper covers every read. */
const PHOTO_COLUMNS = `
  id, event_id, author_guest_id, author_user_id, status, content_hash,
  width, height, byte_size, caption, created_at,
  review_kind, reviewed_at, reviewed_by_user_id,
  media_kind, duration_ms, poster_hash, mission_id, challenge_id, highlighted_at, is_test,
  auto_focal_x, auto_focal_y
`

const INSERT_PHOTO = `
  INSERT INTO photos (
    id, event_id, author_guest_id, author_user_id, status, content_hash,
    width, height, byte_size, caption, created_at,
    review_kind, reviewed_at, reviewed_by_user_id,
    media_kind, duration_ms, poster_hash, mission_id, challenge_id, is_test,
    auto_focal_x, auto_focal_y
  ) VALUES (
    @id, @event_id, @author_guest_id, @author_user_id, @status, @content_hash,
    @width, @height, @byte_size, @caption, @created_at,
    @review_kind, @reviewed_at, @reviewed_by_user_id,
    @media_kind, @duration_ms, @poster_hash, @mission_id, @challenge_id, @is_test,
    @auto_focal_x, @auto_focal_y
  )
`

/**
 * The two totals the event's limits are judged against. Declared beside the insert
 * because `saveManyWithinLimits` runs all three in one transaction, and it is that
 * pairing — not the queries themselves — that enforces the quota.
 *
 * **The sum spans two tables, and it has to.** A clip's upload is staged on the disk the
 * quota exists to protect from the moment it is accepted, and it has no `photos` row
 * until the transcode succeeds — so counting `photos` alone would under-report an event
 * by the whole contents of the queue, for the whole time the queue is draining, and
 * the bytes the media store lists would disagree with the database by exactly that amount. The
 * media store's contract says that difference means a leak worth logging, so it must not
 * be produced routinely by a feature working correctly.
 *
 * The overlap is in the conservative direction and lasts one transaction: a clip's output
 * row is inserted while its job is still `running`, so for that instant the event is
 * charged for both the source and the result. It refuses at the very edge of a full quota
 * rather than over-filling a disk, which is the direction to err in.
 */
const SUM_EVENT_BYTES = `SELECT ${eventHoldingBytesSum(':eventId')} AS value`

/**
 * The same sum, minus one job's staged source.
 *
 * For the transcode worker, and only for it: it inserts a clip's output while that
 * clip's own job is still `running`, so the plain sum charges the event for the source
 * *and* the result it became. A source is routinely twenty times its 720p output, so an
 * event anywhere near its quota refused a clip that plainly fitted.
 *
 * `id IS NOT :excludeClipJobId` rather than `id <> :excludeClipJobId`, because `IS NOT`
 * is the null-safe comparison: with the parameter bound to NULL it reads
 * `id IS NOT NULL`, which is true of every row, so one statement serves both callers
 * and there is no second SQL string to keep in step.
 */
const SUM_EVENT_BYTES_CREDITING_CLIP = `SELECT ${eventHoldingBytesSum(
  ':eventId',
  ':excludeClipJobId',
)} AS value`

/**
 * What every event of one client holds together, for `max_total_bytes`: the per-event sum
 * above summed over the client's events (`clientHoldingBytesSum`), so a status the event sum
 * learns about reaches the client's total in the same edit.
 */
const SUM_CLIENT_BYTES = `SELECT ${clientHoldingBytesSum(':clientId')} AS value`

/** The same, minus one job's staged source — the transcode worker's credit, as above. */
const SUM_CLIENT_BYTES_CREDITING_CLIP = `SELECT ${clientHoldingBytesSum(
  ':clientId',
  ':excludeClipJobId',
)} AS value`

const COUNT_BY_AUTHOR = `
  SELECT COUNT(*) AS value FROM photos WHERE event_id = ? AND author_guest_id = ? AND is_test = 0
`

/**
 * Scoped by `event_id` as well as by `id`: a save is not a licence to reach into
 * another event's row.
 */
const UPDATE_PHOTO = `
  UPDATE photos
     SET author_guest_id     = @author_guest_id,
         author_user_id      = @author_user_id,
         status              = @status,
         content_hash        = @content_hash,
         width               = @width,
         height              = @height,
         byte_size           = @byte_size,
         caption             = @caption,
         created_at          = @created_at,
         review_kind         = @review_kind,
         reviewed_at         = @reviewed_at,
         reviewed_by_user_id = @reviewed_by_user_id,
         media_kind          = @media_kind,
         duration_ms         = @duration_ms,
         poster_hash         = @poster_hash,
         mission_id          = @mission_id
   WHERE id = @id AND event_id = @event_id
`

interface PhotoRow {
  readonly id: string
  readonly event_id: string
  readonly author_guest_id: string | null
  readonly author_user_id: string | null
  /** Narrowed by the `CHECK` constraint on the column, so the mapper trusts it. */
  readonly status: PhotoStatus
  readonly content_hash: string
  readonly width: number
  readonly height: number
  readonly byte_size: number
  readonly caption: string | null
  readonly created_at: string
  readonly review_kind: 'host' | 'automatic' | null
  readonly reviewed_at: string | null
  readonly reviewed_by_user_id: string | null
  /** Narrowed by the `CHECK` on the column; the mapper still refuses anything else. */
  readonly media_kind: string
  readonly duration_ms: number | null
  readonly poster_hash: string | null
  /** Which of the host's prompts this photograph answers (roadmap §2.1), or `null`. */
  readonly mission_id: string | null
  /** The timed challenge this photograph answers (spec 18), or `null`. */
  readonly challenge_id: string | null
  /** The host's star (spec 08). Read here, never written by `save`. */
  readonly highlighted_at: string | null
  /** Migration 045: the rehearsal's photograph (spec 38). */
  readonly is_test: number
  /** Migration 062: the point of interest (spec 53, P2), both or neither. */
  readonly auto_focal_x: number | null
  readonly auto_focal_y: number | null
}

/** Named parameters, so one object binds both the insert and the update. */
interface PhotoBindings {
  readonly id: string
  readonly event_id: string
  readonly author_guest_id: string | null
  readonly author_user_id: string | null
  readonly status: string
  readonly content_hash: string
  readonly width: number
  readonly height: number
  readonly byte_size: number
  readonly caption: string | null
  readonly created_at: string
  readonly review_kind: string | null
  readonly reviewed_at: string | null
  readonly reviewed_by_user_id: string | null
  readonly media_kind: MediaKind
  readonly duration_ms: number | null
  readonly poster_hash: string | null
  readonly mission_id: string | null
  readonly challenge_id: string | null
  readonly is_test: number
  readonly auto_focal_x: number | null
  readonly auto_focal_y: number | null
}

const EMPTY_PAGE: PhotoPage = { items: [], nextCursor: null }

const ZERO_COUNTS: PhotoStatusCounts = { pending: 0, published: 0, rejected: 0, hidden: 0 }

/**
 * A row that contradicts a `CHECK` constraint can only come from a hand-edited
 * database or a migration bug. `Photo.restore` trusts its input, so the mapper is
 * where that trust is verified — loudly, naming the row, rather than inventing an
 * author for a slide that is about to be projected.
 */
const corruptRow = (photoId: string, problem: string): Error =>
  new Error(`photos row ${photoId} ${problem}: the database does not match the schema`)

const trusted = <T>(result: Result<T, DomainError>, photoId: string, column: string): T => {
  if (!result.ok) throw corruptRow(photoId, `has an invalid ${column} (${result.error.code})`)
  return result.value
}

/** `author_guest_id` XOR `author_user_id`, as `photos_one_author` enforces. */
const toAuthor = (row: PhotoRow): PhotoAuthor => {
  if (row.author_guest_id !== null) {
    return { kind: 'guest', guestId: asGuestId(row.author_guest_id) }
  }
  if (row.author_user_id !== null) return { kind: 'host', userId: asUserId(row.author_user_id) }
  throw corruptRow(row.id, 'has neither an author guest nor an author user')
}

const authorColumns = (
  author: PhotoAuthor,
): { readonly guestId: string | null; readonly userId: string | null } =>
  author.kind === 'guest'
    ? { guestId: author.guestId, userId: null }
    : { guestId: null, userId: author.userId }

/**
 * `automatic` keeps `reviewed_by_user_id` null on purpose: "nobody decided this" must
 * stay distinguishable from "the host decided this" when someone asks afterwards how a
 * photo reached the wall.
 */
const toReview = (row: PhotoRow): PhotoReview | null => {
  if (row.review_kind === null) return null

  const at = fromNullableIsoText(row.reviewed_at)
  if (at === null) throw corruptRow(row.id, 'records a review kind but no reviewed_at')
  if (row.review_kind === 'automatic') return { kind: 'automatic', at }

  if (row.reviewed_by_user_id === null) {
    throw corruptRow(row.id, 'records a host review but no reviewed_by_user_id')
  }
  return { kind: 'host', userId: asUserId(row.reviewed_by_user_id), at }
}

const reviewColumns = (
  review: PhotoReview | null,
): {
  readonly kind: string | null
  readonly at: string | null
  readonly userId: string | null
} => {
  if (review === null) return { kind: null, at: null, userId: null }
  if (review.kind === 'host') {
    return { kind: 'host', at: toIsoText(review.at), userId: review.userId }
  }
  return { kind: 'automatic', at: toIsoText(review.at), userId: null }
}

/**
 * The clip facet, or the absence of one.
 *
 * A row that carries one half of a clip and not the other is a corrupt database — the
 * coherence rule cannot be a `CHECK` on this table, because SQLite's `ADD COLUMN` cannot
 * add one and rebuilding `photos` would copy every album that has ever run this schema
 * (migration 003 says so). So it is refused here, loudly, naming the row. The failure
 * mode this replaces is a clip reaching the projector with no duration, which the wall
 * would render as a slide that never advances.
 */
const toFacet = (row: PhotoRow): PhotoFacet => {
  if (row.media_kind === 'photo') {
    if (row.duration_ms !== null || row.poster_hash !== null) {
      throw corruptRow(row.id, 'is a photograph carrying a clip duration or poster')
    }
    return STILL
  }
  if (row.media_kind !== 'clip') {
    throw corruptRow(row.id, `has an unknown media_kind (${row.media_kind})`)
  }
  if (row.duration_ms === null || row.poster_hash === null) {
    throw corruptRow(row.id, 'is a clip with no duration or no poster')
  }
  return {
    kind: 'clip',
    // The cap is deployment configuration and this row was admitted under whatever it
    // was at the time, so the stored value is its own ceiling: re-validating against
    // today's `MAX_CLIP_SECONDS` would make lowering the setting corrupt an existing
    // album rather than apply to the next upload.
    duration: trusted(ClipDuration.create(row.duration_ms, row.duration_ms), row.id, 'duration_ms'),
    posterHash: trusted(ContentHash.create(row.poster_hash), row.id, 'poster_hash'),
  }
}

const facetColumns = (
  facet: PhotoFacet,
): {
  readonly kind: MediaKind
  readonly durationMs: number | null
  readonly posterHash: string | null
} =>
  facet.kind === 'clip'
    ? { kind: 'clip', durationMs: facet.duration.ms, posterHash: facet.posterHash.value }
    : { kind: 'photo', durationMs: null, posterHash: null }

const toBindings = (photo: Photo): PhotoBindings => {
  const props = photo.toProps()
  const author = authorColumns(props.author)
  const review = reviewColumns(props.review)
  const facet = facetColumns(props.facet)

  return {
    id: props.id,
    event_id: props.eventId,
    author_guest_id: author.guestId,
    author_user_id: author.userId,
    status: props.status,
    content_hash: props.contentHash.value,
    width: props.dimensions.width,
    height: props.dimensions.height,
    byte_size: props.byteSize,
    caption: props.caption === null ? null : props.caption.value,
    created_at: toIsoText(props.createdAt),
    review_kind: review.kind,
    reviewed_at: review.at,
    reviewed_by_user_id: review.userId,
    media_kind: facet.kind,
    duration_ms: facet.durationMs,
    poster_hash: facet.posterHash,
    mission_id: props.missionId,
    challenge_id: props.challengeId ?? null,
    is_test: props.isTest === true ? 1 : 0,
    auto_focal_x: props.autoFocal?.x ?? null,
    auto_focal_y: props.autoFocal?.y ?? null,
  }
}

const toPhoto = (row: PhotoRow): Photo =>
  Photo.restore({
    id: asPhotoId(row.id),
    eventId: asEventId(row.event_id),
    author: toAuthor(row),
    status: row.status,
    contentHash: trusted(ContentHash.create(row.content_hash), row.id, 'content_hash'),
    dimensions: trusted(Dimensions.create(row.width, row.height), row.id, 'width or height'),
    byteSize: row.byte_size,
    caption: row.caption === null ? null : trusted(Caption.create(row.caption), row.id, 'caption'),
    createdAt: fromIsoText(row.created_at),
    review: toReview(row),
    facet: toFacet(row),
    // No value object and no validation: a tag is an opaque id whose existence the
    // foreign key already guarantees and whose event scoping this row's own `event_id`
    // already carries. There is nothing here a corrupt value could break that the
    // database has not already refused.
    missionId: row.mission_id === null ? null : asMissionId(row.mission_id),
    challengeId: row.challenge_id === null ? null : asChallengeId(row.challenge_id),
    highlightedAt: fromNullableIsoText(row.highlighted_at),
    isTest: row.is_test === 1,
    autoFocal:
      row.auto_focal_x === null || row.auto_focal_y === null
        ? null
        : { x: row.auto_focal_x, y: row.auto_focal_y },
  })

/**
 * The keyset position: the sort key of the last row of a page.
 *
 * Encoded rather than exposed as two query parameters so a caller cannot mistake it for
 * a page number to increment. Base64url is not a secret — anyone can decode it — which
 * is why `decodeCursor` validates the shape instead of trusting it.
 */
interface Cursor {
  readonly createdAt: string
  readonly id: string
}

const encodeCursor = (row: PhotoRow): string =>
  Buffer.from(JSON.stringify([row.created_at, row.id]), 'utf8').toString('base64url')

const decodeCursor = (raw: string): Cursor => {
  // Restarting from page one on an unreadable cursor would show a guest an album that
  // repeats itself forever instead of surfacing the paging bug. It is the caller's value, so
  // it is a refusal of the request (400), and it is not quoted: nothing logs it.
  const rejected = DomainError.invalid('request.invalid', { fields: 'cursor' })

  let parsed: unknown
  try {
    parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'))
  } catch {
    throw rejected
  }

  if (!Array.isArray(parsed) || parsed.length !== 2) throw rejected
  const [createdAt, id] = parsed
  if (typeof createdAt !== 'string' || typeof id !== 'string') throw rejected
  return { createdAt, id }
}

const requirePositiveLimit = (limit: number, method: string): void => {
  // `LIMIT 0` answers with an empty page and no cursor, which a caller reads as "the
  // album ended".
  if (!Number.isInteger(limit) || limit < 1) {
    throw new Error(`PhotoRepository.${method} requires a positive integer limit, got ${limit}`)
  }
}

const placeholders = (count: number): string => new Array(count).fill('?').join(', ')

interface AggregateRow {
  readonly value: number | null
}

/**
 * `SUM` over an event that has received nothing yet is `NULL`, which is zero bytes
 * rather than a missing answer. One helper for both counters so that conversion lives
 * in a single tested place instead of being spelled `COALESCE` in one query and `?? 0`
 * in the next.
 */
const aggregate = (row: AggregateRow | undefined): number => row?.value ?? 0

export class SqlitePhotoRepository implements PhotoRepository {
  constructor(private readonly db: Db) {}

  async findById(
    eventId: EventId,
    photoId: PhotoId,
    options: { readonly includeTest?: boolean } = {},
  ): Promise<Photo | null> {
    // The rehearsal's photograph is found only by the readers that ask for it (spec 38).
    const row = this.db
      .prepare<[string, string, number], PhotoRow>(
        `SELECT ${PHOTO_COLUMNS} FROM photos
          WHERE event_id = ? AND id = ? AND taken_down_at IS NULL AND (is_test = 0 OR ? = 1)`,
      )
      .get(eventId, photoId, options.includeTest === true ? 1 : 0)

    return row === undefined ? null : toPhoto(row)
  }

  async locate(photoId: PhotoId): Promise<PhotoLocation | null> {
    const row = this.db
      .prepare<[string], { readonly event_id: string; readonly taken_down_at: string | null }>(
        // The operator's take-down reaches the rehearsal's photograph like any other.
        `SELECT event_id, taken_down_at FROM photos WHERE id = ? -- is_test: voulu`,
      )
      .get(photoId)
    return row === undefined
      ? null
      : { eventId: asEventId(row.event_id), takenDownAt: fromNullableIsoText(row.taken_down_at) }
  }

  async countTakenDownBy(eventId: EventId, guestId: GuestId): Promise<number> {
    const row = this.db
      .prepare<[string, string], { readonly total: number }>(
        `SELECT COUNT(*) AS total FROM photos
          WHERE event_id = ? AND author_guest_id = ? AND taken_down_at IS NOT NULL
            AND is_test = 0`,
      )
      .get(eventId, guestId)
    return row?.total ?? 0
  }

  async setTakenDown(eventId: EventId, photoId: PhotoId, at: Date | null): Promise<void> {
    this.db
      .prepare<[string | null, string, string]>(
        `UPDATE photos SET taken_down_at = ? WHERE event_id = ? AND id = ?`,
      )
      .run(at === null ? null : toIsoText(at), eventId, photoId)
  }

  async findByContentHash(eventId: EventId, hash: ContentHash): Promise<Photo | null> {
    const row = this.db
      .prepare<[string, string], PhotoRow>(
        `SELECT ${PHOTO_COLUMNS} FROM photos WHERE event_id = ? AND content_hash = ? AND is_test = 0`,
      )
      .get(eventId, hash.value)

    return row === undefined ? null : toPhoto(row)
  }

  async findIdsReferencing(eventId: EventId, hash: ContentHash): Promise<readonly PhotoId[]> {
    // `poster_hash` is in the predicate and not only `content_hash`: a poster is the one
    // digest this table can hold twice. Event-scoped like everything else here — two
    // events each own their copy of identical bytes, and one must never decide the
    // other's file may go.
    // **A union of two seeks, not one `OR`.** SQLite will not use two different indexes
    // for an `OR` across two columns, so the single-predicate form scanned the event's
    // whole album on every photo delete and on every object the reconciliation sweep
    // considers. `UNION` lets each arm take its own index — `idx_photos_event_hash` and
    // `idx_photos_event_poster` — and dedupes the row a clip matches on both.
    return this.db
      .prepare<[string, string, string, string], { readonly id: string }>(
        // Who else names these bytes: every row does, the rehearsal's included (a file is deleted
        // only when nothing names it).
        `SELECT id FROM photos WHERE event_id = ? AND content_hash = ? -- is_test: voulu
          UNION
         SELECT id FROM photos WHERE event_id = ? AND poster_hash = ? -- is_test: voulu`,
      )
      .all(eventId, hash.value, eventId, hash.value)
      .map((row) => asPhotoId(row.id))
  }

  async listReferencedDigests(eventId: EventId): Promise<ReadonlySet<string>> {
    // Both columns in one pass. `poster_hash` is NULL for every photograph, and
    // filtering it out here keeps the set the size of the digests that exist rather than
    // one entry larger than the album.
    const rows = this.db
      .prepare<[string], { readonly content_hash: string; readonly poster_hash: string | null }>(
        // Every file a row names, the rehearsal's included: the sweep must not collect it early.
        `SELECT content_hash, poster_hash FROM photos WHERE event_id = ? -- is_test: voulu`,
      )
      .all(eventId)

    const digests = new Set<string>()
    for (const row of rows) {
      digests.add(row.content_hash)
      if (row.poster_hash !== null) digests.add(row.poster_hash)
    }
    return digests
  }

  /**
   * One page of the album, newest first, ties broken by descending id.
   *
   * The total order matters beyond tidiness: without the id tie-break two moderators'
   * screens can disagree about what comes next, which is 1.0's per-browser slideshow
   * index in a new costume.
   */
  async list(eventId: EventId, query: PhotoQuery = {}): Promise<PhotoPage> {
    const limit = query.limit
    if (limit !== undefined) requirePositiveLimit(limit, 'list')
    const cursor = query.cursor === undefined ? null : decodeCursor(query.cursor)

    // An explicitly empty status filter matches nothing. `status IN ()` is not valid
    // SQL, and answering with every photo would put a pending one on the wall.
    if (query.statuses !== undefined && query.statuses.length === 0) return EMPTY_PAGE

    // A photograph the operator took down is not part of any page (migration 015).
    const filters = ['event_id = ?', 'taken_down_at IS NULL']
    // The rehearsal's photograph (spec 38): excluded unless the reader asks for it, or only for it.
    const tests = query.tests ?? 'exclude'
    const params: (string | number)[] = [tests, tests, eventId]

    if (query.statuses !== undefined) {
      filters.push(`status IN (${placeholders(query.statuses.length)})`)
      params.push(...query.statuses)
    }
    if (query.authoredBy !== undefined) {
      filters.push('author_guest_id = ?')
      params.push(query.authoredBy)
    }
    if (query.until !== undefined) {
      filters.push('created_at <= ?')
      params.push(toIsoText(query.until))
    }
    if (query.highlightedOnly === true) {
      // Starred and published: a star cannot outlive `published`, but the status is asked
      // anyway, so a favourites page is never one a stale row could widen.
      filters.push("highlighted_at IS NOT NULL AND status = 'published'")
    }
    // `oldestFirst` (the best-of) and `order: 'asc'` (the photo book) ask for the same order.
    const direction = query.order === 'asc' || query.oldestFirst === true ? 'ASC' : 'DESC'
    const recentlyDecided = query.recentlyDecided === true
    if (recentlyDecided && cursor !== null) {
      throw new Error('PhotoRepository.list: a recentlyDecided listing cannot be paged by cursor')
    }
    if (cursor !== null) {
      // The keyset predicate, matching `ORDER BY created_at DESC, id DESC` (or ASC, ASC).
      // An OFFSET here would skip or repeat a photo every time a guest uploads mid-scroll.
      filters.push(
        direction === 'ASC'
          ? '(created_at > ? OR (created_at = ? AND id > ?))'
          : '(created_at < ? OR (created_at = ? AND id < ?))',
      )
      params.push(cursor.createdAt, cursor.createdAt, cursor.id)
    }

    // One row more than asked for: that is what says whether another page exists,
    // without a second scan of the same index to count.
    if (limit !== undefined) params.push(limit + 1)

    const rows = this.db
      .prepare<(string | number)[], PhotoRow>(
        `SELECT ${PHOTO_COLUMNS}
           FROM photos
          WHERE (is_test = 0 AND ? <> 'only' OR is_test = 1 AND ? <> 'exclude')
            AND ${filters.join(' AND ')}
          ORDER BY ${recentlyDecided ? 'COALESCE(reviewed_at, created_at)' : 'created_at'} ${direction}, id ${direction}${limit === undefined ? '' : ' LIMIT ?'}`,
      )
      .all(...params)

    const exhausted = limit === undefined || rows.length <= limit
    const page = exhausted ? rows : rows.slice(0, limit)
    const last = exhausted ? undefined : page.at(-1)
    return {
      items: page.map(toPhoto),
      nextCursor: last === undefined ? null : encodeCursor(last),
    }
  }

  async countPublishedPhotos(eventId: EventId): Promise<number> {
    const row = this.db
      .prepare<[string], { readonly count: number }>(
        `SELECT COUNT(*) AS count FROM photos
          WHERE event_id = ? AND taken_down_at IS NULL AND status = 'published' AND media_kind = 'photo'
            AND is_test = 0`,
      )
      .get(eventId)
    return row?.count ?? 0
  }

  async countPublishedPhotosSince(
    eventId: EventId,
    since: { readonly sent: Date; readonly approved: Date },
  ): Promise<number> {
    const row = this.db
      .prepare<[string, string, string], { readonly count: number }>(
        `SELECT COUNT(*) AS count FROM photos
          WHERE event_id = ? AND taken_down_at IS NULL AND status = 'published' AND media_kind = 'photo'
            AND is_test = 0 AND (created_at > ? OR reviewed_at > ?)`,
      )
      .get(eventId, since.sent.toISOString(), since.approved.toISOString())
    return row?.count ?? 0
  }

  async countsByStatus(eventId: EventId): Promise<PhotoStatusCounts> {
    const counts: Record<PhotoStatus, number> = { ...ZERO_COUNTS }

    for (const row of this.db
      .prepare<[string], { readonly status: PhotoStatus; readonly count: number }>(
        `SELECT status, COUNT(*) AS count FROM photos
          WHERE event_id = ? AND taken_down_at IS NULL AND is_test = 0 GROUP BY status`,
      )
      .all(eventId)) {
      counts[row.status] = row.count
    }
    return counts
  }

  /**
   * Drives the event byte quota, so it counts every status: a rejected photo still
   * occupies the disk it was written to.
   */
  async totalBytes(eventId: EventId): Promise<number> {
    return aggregate(
      this.db.prepare<{ readonly eventId: string }, AggregateRow>(SUM_EVENT_BYTES).get({ eventId }),
    )
  }

  async clientTotalBytes(clientId: ClientId): Promise<number> {
    return aggregate(
      this.db
        .prepare<{ readonly clientId: string }, AggregateRow>(SUM_CLIENT_BYTES)
        .get({ clientId }),
    )
  }

  async countByAuthor(eventId: EventId, guestId: GuestId): Promise<number> {
    return aggregate(
      this.db.prepare<[string, string], AggregateRow>(COUNT_BY_AUTHOR).get(eventId, guestId),
    )
  }

  /**
   * Update-or-insert one photo: the moderation decision and the caption paths.
   *
   * A photo already stored under this id is updated rather than replaced: SQLite's
   * `INSERT OR REPLACE` deletes the conflicting row first, and `reactions.photo_id`
   * cascades from `photos` — so a re-saved photo would silently lose every reaction
   * the room had given it. A duplicate `(event_id, content_hash)` still raises, which
   * is what makes a double-tapped submit one slide instead of two.
   *
   * The two statements are one transaction because they are one decision: without it a
   * concurrent insert between the miss and the insert turns an update into a raise.
   */
  async save(photo: Photo): Promise<void> {
    const update = this.db.prepare<PhotoBindings>(UPDATE_PHOTO)
    const insert = this.db.prepare<PhotoBindings>(INSERT_PHOTO)
    const bindings = toBindings(photo)
    const clearStar = this.db.prepare<[string, string]>(
      `UPDATE photos SET highlighted_at = NULL WHERE event_id = ? AND id = ?`,
    )

    this.db
      .transaction(() => {
        if (update.run(bindings).changes === 0) insert.run(bindings)
        // The star is not rewritten from the aggregate, but it does not outlive `published`.
        if (photo.status !== 'published') {
          clearStar.run(photo.eventId, photo.id)
        }
      })
      .immediate()
  }

  /**
   * The upload batch: count, sum, decide and insert, all inside one write transaction.
   *
   * This is the fix for a real race. The quota used to be decided by the use case from
   * a `SUM` taken before the batch was even rendered, and `await`s sat between that read
   * and the insert — so two guests uploading at the same moment both read the same
   * usage, both passed, and the quota was beatable by a factor equal to the number of
   * requests in flight. The same held for the per-guest cap.
   *
   * What makes the check exact is that better-sqlite3 is **synchronous**: no `await` can
   * be written between the `SUM` below and the `INSERT`s that follow it, so no other
   * request can run in between. `.immediate()` extends that across connections — it
   * takes the write lock before the first read, so the totals are the last committed
   * state and no other writer can commit between the check and the insert. A deferred
   * transaction would open on a read snapshot and raise `SQLITE_BUSY_SNAPSHOT` when it
   * tried to upgrade: still correct, but delivered as a failed upload rather than as an
   * enforced quota.
   *
   * No counter column, deliberately. `used_bytes` on `events` would make this a single
   * conditional `UPDATE`, but it is derived state: `photos` rows also disappear through
   * `ON DELETE CASCADE` from `guests` and `events`, which no repository method observes,
   * so the counter would drift from the rows it summarises and nothing would say so.
   * The sum is the truth; the transaction is what makes reading it safe.
   */
  async saveManyWithinLimits(
    eventId: EventId,
    photos: readonly Photo[],
    limits: PhotoAdmissionLimits,
  ): Promise<readonly PhotoAdmission[]> {
    const insert = this.db.prepare<PhotoBindings>(INSERT_PHOTO)
    const sumBytes = this.db.prepare<
      { readonly eventId: string; readonly excludeClipJobId: string | null },
      AggregateRow
    >(SUM_EVENT_BYTES_CREDITING_CLIP)
    const countAuthored = this.db.prepare<[string, string], AggregateRow>(COUNT_BY_AUTHOR)
    // Absent for every caller but the transcode worker; see `replacesStagedClip`.
    const excludeClipJobId = limits.replacesStagedClip ?? null
    // Absent for an event with no client, or a client with no `max_total_bytes`: then the
    // second sum is not even prepared, and the loop below is the one it always was.
    const clientBytes = limits.clientBytes ?? null
    const sumClientBytes =
      clientBytes === null
        ? null
        : this.db.prepare<
            { readonly clientId: string; readonly excludeClipJobId: string | null },
            AggregateRow
          >(SUM_CLIENT_BYTES_CREDITING_CLIP)

    return this.db
      .transaction((): readonly PhotoAdmission[] => {
        let usedBytes = aggregate(sumBytes.get({ eventId, excludeClipJobId }))
        // The client's whole, read in the same transaction as the event's own: every event of
        // the client counted under the same write lock, which is what makes the ceiling hold
        // when two events of one client are being uploaded to at once.
        let clientUsedBytes =
          clientBytes === null || sumClientBytes === null
            ? 0
            : aggregate(sumClientBytes.get({ clientId: clientBytes.clientId, excludeClipJobId }))
        /** One `COUNT` per author, then kept in step with what this batch inserts. */
        const authored = new Map<string, number>()
        const alreadyBy = (guestId: GuestId): number => {
          const known = authored.get(guestId)
          if (known !== undefined) return known

          const counted = aggregate(countAuthored.get(eventId, guestId))
          authored.set(guestId, counted)
          return counted
        }

        const verdicts: PhotoAdmission[] = []
        for (const photo of photos) {
          const author = photo.author
          const guestId = author.kind === 'guest' ? author.guestId : null

          // The decision is the domain's, shared with the fake: the author's cap, then the
          // event's quota, then the client's ceiling. This loop only brings the sums.
          const refusal = photoRefusalFor(
            {
              byteSize: photo.byteSize,
              heldByAuthor: guestId === null ? null : alreadyBy(guestId),
            },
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

          insert.run(toBindings(photo))
          usedBytes += photo.byteSize
          clientUsedBytes += photo.byteSize
          if (guestId !== null) authored.set(guestId, alreadyBy(guestId) + 1)
          verdicts.push({ photoId: photo.id, refusal: null })
        }
        return verdicts
      })
      .immediate()
  }

  async setHighlighted(eventId: EventId, photoId: PhotoId, at: Date | null): Promise<boolean> {
    // The status is part of the write, so a hide landing a moment earlier leaves no star.
    const result =
      at === null
        ? this.db
            .prepare<[string, string]>(
              `UPDATE photos SET highlighted_at = NULL
                WHERE event_id = ? AND id = ? AND taken_down_at IS NULL`,
            )
            .run(eventId, photoId)
        : this.db
            .prepare<[string, string, string]>(
              `UPDATE photos SET highlighted_at = COALESCE(highlighted_at, ?)
                WHERE event_id = ? AND id = ? AND status = 'published' AND taken_down_at IS NULL`,
            )
            .run(toIsoText(at), eventId, photoId)
    return result.changes > 0
  }

  async countHighlighted(eventId: EventId): Promise<number> {
    const row = this.db
      .prepare<[string], AggregateRow>(
        `SELECT COUNT(*) AS value FROM photos
          WHERE event_id = ? AND highlighted_at IS NOT NULL
            AND status = 'published' AND taken_down_at IS NULL AND is_test = 0`,
      )
      .get(eventId)
    return aggregate(row)
  }

  async listTestPhotos(eventId: EventId): Promise<readonly Photo[]> {
    return this.db
      .prepare<[string], PhotoRow>(
        // The erasure of the rehearsal: every row of it, a taken-down one too.
        `SELECT ${PHOTO_COLUMNS} FROM photos WHERE event_id = ? AND is_test = 1 -- is_test: voulu`,
      )
      .all(eventId)
      .map(toPhoto)
  }

  async setAutoFocal(eventId: EventId, photoId: PhotoId, point: AutoFocal): Promise<void> {
    this.db
      .prepare<[number, number, string, string]>(
        'UPDATE photos SET auto_focal_x = ?, auto_focal_y = ? WHERE event_id = ? AND id = ?',
      )
      .run(point.x, point.y, eventId, photoId)
  }

  async listAwaitingAutoFocal(eventId: EventId): Promise<readonly AwaitingAutoFocal[]> {
    return this.db
      .prepare<[string], { readonly id: string; readonly content_hash: string }>(
        `SELECT id, content_hash FROM photos
          WHERE event_id = ? AND auto_focal_x IS NULL AND media_kind = 'photo' AND is_test = 0
          ORDER BY created_at, id`,
      )
      .all(eventId)
      .map((row) => ({
        id: asPhotoId(row.id),
        contentHash: trusted(ContentHash.create(row.content_hash), row.id, 'content_hash'),
      }))
  }

  async listEventsAwaitingAutoFocal(): Promise<readonly EventId[]> {
    return this.db
      .prepare<[], { readonly event_id: string }>(
        `SELECT DISTINCT event_id FROM photos
          WHERE auto_focal_x IS NULL AND media_kind = 'photo' AND is_test = 0`,
      )
      .all()
      .map((row) => asEventId(row.event_id))
  }

  async listEventsHoldingTest(): Promise<readonly EventId[]> {
    return this.db
      .prepare<[], { readonly event_id: string }>(
        // The sweep asks which events still hold a rehearsal's photograph.
        `SELECT DISTINCT event_id FROM photos WHERE is_test = 1 -- is_test: voulu`,
      )
      .all()
      .map((row) => asEventId(row.event_id))
  }

  async delete(eventId: EventId, photoId: PhotoId): Promise<void> {
    this.db
      .prepare<[string, string]>(`DELETE FROM photos WHERE event_id = ? AND id = ?`)
      .run(eventId, photoId)
  }

  /**
   * Bulk moderation, in one transaction, returning only the ids that actually moved.
   *
   * The transition table is consulted directly rather than through `Photo`: a bulk
   * publish over a two-hundred-photo selection reads one column per row instead of
   * hydrating two hundred aggregates, and `canTransition` is the same single source of
   * truth the entity uses.
   *
   * A photo already in the target status is skipped rather than re-stamped, so the use
   * case announces exactly what changed and the console's undo covers exactly that. An
   * id under another event finds no row, which is what makes cross-tenant moderation
   * impossible here.
   */
  async updateStatuses(
    eventId: EventId,
    photoIds: readonly PhotoId[],
    status: PhotoStatus,
    review: PhotoReview,
  ): Promise<readonly PhotoId[]> {
    const decision = reviewColumns(review)
    const current = this.db.prepare<[string, string], { readonly status: PhotoStatus }>(
      // The host's decision reaches the rehearsal's photograph too: it is the gesture of the evening.
      `SELECT status FROM photos WHERE event_id = ? AND id = ? AND taken_down_at IS NULL
          -- is_test: voulu`,
    )
    const move = this.db.prepare<
      [string, string | null, string | null, string | null, string, string]
    >(
      `UPDATE photos
          SET status = ?, review_kind = ?, reviewed_at = ?, reviewed_by_user_id = ?
        WHERE event_id = ? AND id = ?`,
    )

    const clearStar = this.db.prepare<[string, string]>(
      `UPDATE photos SET highlighted_at = NULL WHERE event_id = ? AND id = ?`,
    )

    const changed: PhotoId[] = []
    this.db
      .transaction(() => {
        for (const photoId of photoIds) {
          const row = current.get(eventId, photoId)
          if (row === undefined || row.status === status) continue
          if (!canTransition(row.status, status)) continue

          move.run(status, decision.kind, decision.at, decision.userId, eventId, photoId)
          if (status !== 'published') clearStar.run(eventId, photoId)
          changed.push(photoId)
        }
      })
      .immediate()

    return changed
  }
}
