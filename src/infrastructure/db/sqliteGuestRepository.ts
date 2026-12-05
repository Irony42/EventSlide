import type { Db } from './connection'
import { fromIsoText, fromNullableIsoText, toIsoText } from './rowMapping'
import type { GuestRepository } from '../../application/ports/guestRepository'
import { parseChannelKind, type ChannelKind } from '../../domain/channels/channelKind'
import { DisplayName } from '../../domain/guests/displayName'
import { Guest, type ChannelIdentity, type NoticeAcknowledgement } from '../../domain/guests/guest'
import { asEventId, asGuestId, type EventId, type GuestId } from '../../domain/shared/ids'

/**
 * `GuestRepository` over SQLite.
 *
 * The port is asynchronous and better-sqlite3 is synchronous, which is deliberate:
 * the port must be implementable by something that goes over a socket, and a use case
 * must never be written against the assumption that a read is free.
 */

interface GuestRow {
  readonly id: string
  readonly event_id: string
  readonly display_name: string | null
  readonly joined_at: string
  readonly last_seen_at: string
  readonly revoked_at: string | null
  /** Migration 006. Both or neither — the schema checks it. */
  readonly notice_revision: string | null
  readonly notice_acknowledged_at: string | null
  /** Migration 033. Both or neither — the schema checks it. */
  readonly channel: string | null
  readonly channel_sender_key: string | null
  /** Migration 039: made for the note of a guest who cannot come, never counted as a guest. */
  readonly via_rsvp: number
  /** Migration 045: the rehearsal's guest (spec 38). */
  readonly is_test: number
  /** Not a column — see {@link SELECT_GUEST}. */
  readonly photo_count: number
}

interface CountRow {
  readonly total: number
}

/** Just the two columns a credit needs. See {@link SELECT_GUEST_NAMES}. */
interface GuestNameRow {
  readonly id: string
  readonly display_name: string | null
}

const placeholders = (count: number): string => new Array(count).fill('?').join(', ')

/**
 * How many ids go into one `IN` list.
 *
 * SQLite caps the bound parameters of a statement, and older builds cap it at 999 — the
 * wall reads up to 500 photos, so a single batch is within reach today and would stop
 * being so the moment that window grows. Chunking costs one extra statement per 200
 * guests and removes the failure mode entirely; each chunk is still one index seek per
 * id rather than a scan.
 */
const NAME_BATCH_SIZE = 200

/**
 * Names only, for the wall's credit line.
 *
 * Deliberately not `SELECT_GUEST`: that projection derives `photo_count` with a
 * correlated subquery per row, which a public projector has no use for and should not
 * provoke. `event_id` leads the predicate for the usual reason — a guest id learned at
 * one party must not resolve a name at another.
 */
const SELECT_GUEST_NAMES = (count: number): string => `
  SELECT id, display_name
    FROM guests
   WHERE event_id = ?
     AND is_test = 0
     AND id IN (${placeholders(count)})
`

/** The channel of each guest who came through one: the badge of the moderation console, nothing else. */
const SELECT_GUEST_CHANNELS = (count: number): string => `
  SELECT id, channel
    FROM guests
   WHERE event_id = ?
     AND is_test = 0
     AND channel IS NOT NULL
     AND id IN (${placeholders(count)})
`

/**
 * `Guest.photoCount` is a projection, not stored state.
 *
 * There is no `guests.photo_count` column and there must not be one. Ingest writes a
 * photo row and a media file; keeping a counter on the guest as well would make an
 * upload a two-aggregate write, and better-sqlite3 transactions are synchronous — they
 * cannot contain the `await` that ingest needs between verifying the bytes and
 * inserting the row. So the two writes could not be made atomic, and a counter would
 * drift on every half-failed upload, exactly as 1.0's did. A count recomputed from
 * `photos` on every read cannot drift.
 *
 * The subquery matches `idx_photos_event_author (event_id, author_guest_id)`, and it
 * carries `event_id` as well as the guest id: rule 5 of CLAUDE.md holds for a
 * projection too, so a stray photo row filed under another event cannot inflate a
 * guest's count here.
 */
const GUEST_COLUMNS = `g.id,
         g.event_id,
         g.display_name,
         g.joined_at,
         g.last_seen_at,
         g.revoked_at,
         g.notice_revision,
         g.notice_acknowledged_at,
         g.channel,
         g.channel_sender_key,
         g.via_rsvp,
         g.is_test,
         (SELECT COUNT(*)
            FROM photos p
           WHERE p.event_id        = g.event_id
             AND p.author_guest_id = g.id
             AND p.is_test = 0
             AND p.taken_down_at IS NULL) AS photo_count`

/**
 * Every read of a whole guest, **without the rehearsal's guest** (spec 38, ADR 0022): it is in no
 * list, no count and no credit. The caller's own condition goes in `where`.
 */
const SELECT_GUEST = (where: string): string => `
  SELECT ${GUEST_COLUMNS}
    FROM guests g
   WHERE g.is_test = 0
     AND ${where}
`

/**
 * The same, **with** the rehearsal's guest, for the two readers that must see it: the identity a
 * token names (the rehearsal's guest holds one) and the rehearsal's own arrival and erasure.
 */
const SELECT_ANY_GUEST = (where: string): string => `
  SELECT ${GUEST_COLUMNS}
    FROM guests g
   -- is_test: voulu. The rehearsal's guest is its own identity and its own erasure's subject.
   WHERE ${where}
`

/**
 * `INSERT … ON CONFLICT (id) DO UPDATE`, never `INSERT OR REPLACE`.
 *
 * REPLACE deletes the conflicting row before inserting the new one, and foreign keys
 * are ON for this connection — so `photos.author_guest_id … ON DELETE CASCADE` would
 * fire and a guest renaming themselves mid-party would take their own photos off the
 * wall. An upsert on the primary key updates in place and touches nothing else.
 *
 * `photo_count` is absent on purpose: it is derived, so writing it is not possible and
 * the entity's value is discarded here.
 *
 * `channel` and `channel_sender_key` are absent from the update for the same kind of reason: a
 * messaging identity is set when the guest is created and never changes, so a save carrying another one
 * cannot re-key a guest (the unique index on the pair is what finds them again).
 *
 * `event_id` is absent for a different reason: `guests.id` is unique on its own, so
 * updating it would let a save carrying the wrong event re-file another event's guest
 * — overwriting that guest's name and presence, and detaching their photos from the
 * count derived above. A guest belongs to one event for life; the `WHERE` keeps the
 * write off the row instead of moving it, and `save` turns the resulting no-op into a
 * loud failure rather than a silent one.
 */
const UPSERT_GUEST = `
  INSERT INTO guests (id, event_id, display_name, joined_at, last_seen_at, revoked_at,
                      notice_revision, notice_acknowledged_at, channel, channel_sender_key, via_rsvp,
                      is_test)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT (id) DO UPDATE SET display_name           = excluded.display_name,
                                 joined_at              = excluded.joined_at,
                                 last_seen_at           = excluded.last_seen_at,
                                 revoked_at             = excluded.revoked_at,
                                 notice_revision        = excluded.notice_revision,
                                 notice_acknowledged_at = excluded.notice_acknowledged_at
                           WHERE guests.event_id = excluded.event_id
`

/**
 * Presence and nothing else, forward only. A column list of one is the point: this runs on every
 * guest request, and the upsert above rewrites the revocation and the name from a stale read.
 * The ISO text is fixed-width UTC, so `<` on it is chronological.
 */
const TOUCH_GUEST = `
  UPDATE guests
     SET last_seen_at = ?
   WHERE event_id     = ?
     AND id           = ?
     AND last_seen_at < ?
`

/**
 * The host's "who is in the room right now", polled while the party runs, so it must
 * be served from `idx_guests_event_seen (event_id, last_seen_at DESC)` rather than by
 * walking the guest list. `>=` includes the boundary instant: a window is closed at
 * its own edge, and the use case computes `since` from the injected clock.
 */
const COUNT_ACTIVE = `
  SELECT COUNT(*) AS total
    FROM guests
   WHERE event_id     = ?
     AND last_seen_at >= ?
     AND revoked_at IS NULL
     AND via_rsvp       = 0
     AND is_test        = 0
`

/** Guest rows of the event that are not revoked, the rehearsal's excluded: the seats taken. */
const COUNT_BY_EVENT = `
  SELECT COUNT(*) AS total
    FROM guests
   WHERE event_id = ?
     AND revoked_at IS NULL
     AND is_test  = 0
`

/**
 * A name the domain refuses is a corrupt row, not a user error: `DisplayName` parsed
 * it on the way in. Failing loudly beats silently projecting a guest as anonymous, or
 * worse, putting an unnormalised name on a projector.
 */
const toDisplayName = (raw: string | null): DisplayName | null => {
  if (raw === null) return null

  const parsed = DisplayName.create(raw)
  if (!parsed.ok) {
    throw new Error(`guests.display_name holds a value the domain rejects (${parsed.error.code})`)
  }
  return parsed.value
}

/**
 * The two notice columns as one value, or `null`.
 *
 * Read as a pair because they are written as one, and the `CHECK` in migration 006
 * refuses a row holding only one of them — so the half-written case cannot be stored, and
 * the answer for it here would be the safe one anyway: no acknowledgement, which asks the
 * guest to read the notice again rather than telling them they read one nobody can date.
 */
const toNoticeAcknowledgement = (row: GuestRow): NoticeAcknowledgement | null =>
  row.notice_revision === null || row.notice_acknowledged_at === null
    ? null
    : { revision: row.notice_revision, at: fromIsoText(row.notice_acknowledged_at) }

/**
 * The channel columns as one value, or `null`. A channel the domain does not know is a corrupt row, as a
 * display name it refuses is: failing loudly beats treating a guest of a channel as a guest of the web.
 */
const toChannelIdentity = (row: GuestRow): ChannelIdentity | null => {
  if (row.channel === null || row.channel_sender_key === null) return null
  const channel = parseChannelKind(row.channel)
  if (!channel.ok) {
    throw new Error(`guests.channel holds a value the domain rejects (${channel.error.code})`)
  }
  return { channel: channel.value, senderKey: row.channel_sender_key }
}

const toGuest = (row: GuestRow): Guest =>
  Guest.restore({
    id: asGuestId(row.id),
    eventId: asEventId(row.event_id),
    displayName: toDisplayName(row.display_name),
    joinedAt: fromIsoText(row.joined_at),
    lastSeenAt: fromIsoText(row.last_seen_at),
    revokedAt: fromNullableIsoText(row.revoked_at),
    photoCount: row.photo_count,
    noticeAcknowledgement: toNoticeAcknowledgement(row),
    channelIdentity: toChannelIdentity(row),
    viaRsvp: row.via_rsvp === 1,
    isTest: row.is_test === 1,
  })

/**
 * `COUNT(*)` without `GROUP BY` always returns exactly one row, but the driver cannot
 * express that — `get` is typed as possibly absent. Summing the rows yields the same
 * number without a guard that no test could ever reach.
 */
const sumOf = (rows: readonly CountRow[]): number =>
  rows.reduce((total, row) => total + row.total, 0)

export class SqliteGuestRepository implements GuestRepository {
  constructor(private readonly db: Db) {}

  async findById(
    eventId: EventId,
    guestId: GuestId,
    options: { readonly includeTest?: boolean } = {},
  ): Promise<Guest | null> {
    const where = 'g.event_id = ? AND g.id = ?'
    const row = this.db
      .prepare<[string, string], GuestRow>(
        options.includeTest === true ? SELECT_ANY_GUEST(where) : SELECT_GUEST(where),
      )
      .get(eventId, guestId)

    return row === undefined ? null : toGuest(row)
  }

  async findTest(eventId: EventId): Promise<Guest | null> {
    const row = this.db
      .prepare<[string], GuestRow>(
        SELECT_ANY_GUEST('g.event_id = ? AND g.is_test = 1 ORDER BY g.joined_at LIMIT 1'),
      )
      .get(eventId)

    return row === undefined ? null : toGuest(row)
  }

  async listEventsHoldingTest(): Promise<readonly EventId[]> {
    return this.db
      .prepare<[], { readonly event_id: string }>(
        // The sweep asks which events still hold a rehearsal's guest.
        `SELECT DISTINCT event_id FROM guests WHERE is_test = 1 -- is_test: voulu`,
      )
      .all()
      .map((row) => asEventId(row.event_id))
  }

  async findNamesByIds(
    eventId: EventId,
    guestIds: readonly GuestId[],
  ): Promise<ReadonlyMap<GuestId, string>> {
    const names = new Map<GuestId, string>()

    // `id IN ()` is not valid SQL, and a wall playing nothing but the host's own photos
    // must not prepare a statement at all.
    if (guestIds.length === 0) return names

    // A playlist is many photos by few guests, so the same id arrives repeatedly. Asking
    // for it once keeps the bound-parameter count proportional to the guests in the room
    // rather than to the slides on the screen.
    const unique = [...new Set(guestIds)]

    for (let from = 0; from < unique.length; from += NAME_BATCH_SIZE) {
      const chunk = unique.slice(from, from + NAME_BATCH_SIZE)
      const rows = this.db
        .prepare<string[], GuestNameRow>(SELECT_GUEST_NAMES(chunk.length))
        .all(eventId, ...chunk)

      for (const row of rows) {
        // Parsed rather than passed through: a stored name the domain refuses is a
        // corrupt row here exactly as it is in `findById`, and failing loudly beats
        // putting an unnormalised name on a projector.
        const name = toDisplayName(row.display_name)
        if (name !== null) names.set(asGuestId(row.id), name.value)
      }
    }

    return names
  }

  async findChannelsByIds(
    eventId: EventId,
    guestIds: readonly GuestId[],
  ): Promise<ReadonlyMap<GuestId, ChannelKind>> {
    const channels = new Map<GuestId, ChannelKind>()
    if (guestIds.length === 0) return channels

    const unique = [...new Set(guestIds)]
    for (let from = 0; from < unique.length; from += NAME_BATCH_SIZE) {
      const chunk = unique.slice(from, from + NAME_BATCH_SIZE)
      const rows = this.db
        .prepare<string[], { readonly id: string; readonly channel: string }>(
          SELECT_GUEST_CHANNELS(chunk.length),
        )
        .all(eventId, ...chunk)

      for (const row of rows) {
        // Parsed, as a stored channel the domain does not know is a corrupt row, not a badge.
        const channel = parseChannelKind(row.channel)
        if (channel.ok) channels.set(asGuestId(row.id), channel.value)
      }
    }
    return channels
  }

  async findByChannelSender(
    eventId: EventId,
    channel: ChannelKind,
    senderKey: string,
  ): Promise<Guest | null> {
    const row = this.db
      .prepare<[string, string, string], GuestRow>(
        SELECT_GUEST('g.event_id = ? AND g.channel = ? AND g.channel_sender_key = ?'),
      )
      .get(eventId, channel, senderKey)

    return row === undefined ? null : toGuest(row)
  }

  async list(eventId: EventId): Promise<readonly Guest[]> {
    // Most recently seen first, id as the tie-break. The tie-break is not cosmetic:
    // without it two moderation screens listing the same guests could disagree, which
    // is the defect class behind 1.0's per-browser slideshow index.
    const rows = this.db
      .prepare<[string], GuestRow>(
        SELECT_GUEST('g.event_id = ? AND g.via_rsvp = 0 ORDER BY g.last_seen_at DESC, g.id'),
      )
      .all(eventId)

    return rows.map(toGuest)
  }

  async countActiveByEvent(eventId: EventId): Promise<number> {
    return sumOf(this.db.prepare<[string], CountRow>(COUNT_BY_EVENT).all(eventId))
  }

  async countActive(eventId: EventId, since: Date): Promise<number> {
    return sumOf(
      this.db.prepare<[string, string], CountRow>(COUNT_ACTIVE).all(eventId, toIsoText(since)),
    )
  }

  async save(guest: Guest): Promise<void> {
    const props = guest.toProps()

    const written = this.db
      .prepare<
        [
          string,
          string,
          string | null,
          string,
          string,
          string | null,
          string | null,
          string | null,
          string | null,
          string | null,
          number,
          number,
        ]
      >(UPSERT_GUEST)
      .run(
        props.id,
        props.eventId,
        props.displayName === null ? null : props.displayName.value,
        toIsoText(props.joinedAt),
        toIsoText(props.lastSeenAt),
        props.revokedAt === null ? null : toIsoText(props.revokedAt),
        props.noticeAcknowledgement?.revision ?? null,
        props.noticeAcknowledgement === null ? null : toIsoText(props.noticeAcknowledgement.at),
        props.channelIdentity?.channel ?? null,
        props.channelIdentity?.senderKey ?? null,
        props.viaRsvp === true ? 1 : 0,
        props.isTest === true ? 1 : 0,
      )

    // The `WHERE` above skipped the update, so this id is held by a guest at another
    // event. Nothing was written — and a caller told the save succeeded would go on to
    // grant that guest upload rights here.
    if (written.changes === 0) {
      throw new Error(`guests.id ${props.id} is already held by a guest of another event`)
    }
  }

  async touch(eventId: EventId, guestId: GuestId, at: Date): Promise<void> {
    const stamp = toIsoText(at)
    this.db
      .prepare<[string, string, string, string]>(TOUCH_GUEST)
      .run(stamp, eventId, guestId, stamp)
  }

  async delete(eventId: EventId, guestId: GuestId): Promise<void> {
    // Scoped by event like every read: a guest id learned at one party must not delete
    // a row at another. Deleting nothing is success — the port is idempotent.
    this.db
      .prepare<[string, string]>(`DELETE FROM guests WHERE event_id = ? AND id = ?`)
      .run(eventId, guestId)
  }
}
