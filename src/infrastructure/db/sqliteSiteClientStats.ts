import type { SiteClientStatsReader } from '../../application/ports/siteClientStatsReader'
import type { SitePageRequest } from '../../application/ports/siteOverview'
import { isClientLocale } from '../../domain/clients/clientLocale'
import { asEventId, type ClientId, type EventId } from '../../domain/shared/ids'
import {
  GUEST_LOCALE_METRICS,
  guestLocaleCounts,
  rhythmWindow,
  type SiteClientStats,
  type SiteClientTotals,
  type SiteEventStats,
} from '../../domain/site/clientStats'
import type Database from 'better-sqlite3'
import type { Db } from './connection'
import { fromIsoText } from './rowMapping'

/**
 * `SiteClientStatsReader` over SQLite (spec 44, track C): aggregate statements that select **counts
 * and one closed language code, nothing else**, so no id of a photograph or a guest, no name, no
 * caption and no address can leave this file. Every figure leaves out the rehearsal's photographs
 * (`is_test = 0`) and what the operator took down (`taken_down_at IS NULL`).
 *
 * The per-event figures reuse the host statistics page's own statements (`STATS_SQL`: guests, senders,
 * reactions and the quarter-hour rhythm), so the operator and the host read the same numbers.
 *
 * The page of events is chosen like `SqliteSiteOverview.clientEvents` does it (keyset on
 * `(created_at, id)` descending, scoped to the client), so both answers name the same events.
 */

const CLIENT_EXISTS = `SELECT c.id FROM clients c WHERE c.id = :clientId`

const EVENT_PAGE_FIRST = `SELECT e.id FROM events e WHERE e.client_id = :clientId
 ORDER BY e.created_at DESC, e.id DESC LIMIT :limit`

const EVENT_PAGE_AFTER = `SELECT e.id FROM events e
 WHERE e.client_id = :clientId
   AND (e.created_at < :cursorAt OR (e.created_at = :cursorAt AND e.id < :cursorId))
 ORDER BY e.created_at DESC, e.id DESC LIMIT :limit`

const EVENT_CURSOR = `SELECT e.created_at, e.id FROM events e WHERE e.id = :id AND e.client_id = :clientId`

// Senders are counted among the guests who came (`via_rsvp = 0`, not the rehearsal's), the very
// population `guests` counts, so the share of senders can never pass 100 %.
const TOTAL_MEDIA = `SELECT COALESCE(SUM(p.media_kind = 'photo'), 0)                               AS photos,
       COALESCE(SUM(p.media_kind = 'photo' AND p.author_user_id IS NOT NULL), 0)   AS host_photos,
       COALESCE(SUM(p.media_kind = 'clip'), 0)                                     AS clips,
       COALESCE(SUM(p.media_kind = 'clip' AND p.author_user_id IS NOT NULL), 0)    AS host_clips,
       COALESCE(SUM(CASE WHEN p.media_kind = 'clip' THEN p.duration_ms END), 0)    AS clip_duration_ms
  FROM photos p JOIN events e ON e.id = p.event_id
 WHERE e.client_id = :clientId AND p.taken_down_at IS NULL AND p.is_test = 0`

const TOTAL_SENDERS = `SELECT COUNT(DISTINCT p.author_guest_id) AS senders
  FROM photos p
  JOIN guests g ON g.id = p.author_guest_id
  JOIN events e ON e.id = p.event_id
 WHERE e.client_id = :clientId AND p.taken_down_at IS NULL AND p.is_test = 0
   AND g.via_rsvp = 0 AND g.is_test = 0`

const TOTAL_GUESTS = `SELECT COUNT(*) AS guests,
       COALESCE(SUM(g.channel = 'telegram'), 0) AS telegram_guests
  FROM guests g JOIN events e ON e.id = g.event_id
 WHERE e.client_id = :clientId AND g.via_rsvp = 0 AND g.is_test = 0`

const TOTAL_REACTIONS = `SELECT COUNT(*) AS reactions
  FROM reactions r
  JOIN photos p ON p.id = r.photo_id AND p.event_id = r.event_id
  JOIN events e ON e.id = r.event_id
 WHERE e.client_id = :clientId AND p.taken_down_at IS NULL AND p.is_test = 0`

const TOTAL_LOCALES = `SELECT c.metric AS metric, SUM(c.value) AS total
  FROM event_stats_counters c JOIN events e ON e.id = c.event_id
 WHERE e.client_id = :clientId AND c.metric IN (SELECT value FROM json_each(:metrics))
 GROUP BY c.metric`

// The per-event figures of a whole page, **one statement each**, grouped by event over the ids of the
// page (`json_each`), so a page of two hundred events costs eight statements and not fourteen hundred.
// Every one is bounded by `event_id`, which the photo, guest and reaction indexes lead with.
const PAGE_IDS = `event_id IN (SELECT value FROM json_each(:ids))`

const PAGE_CLIPS = `SELECT event_id, COUNT(*) AS total FROM photos
 WHERE ${PAGE_IDS} AND media_kind = 'clip' AND taken_down_at IS NULL AND is_test = 0
 GROUP BY event_id`

const PAGE_PEAK = `SELECT event_id, MAX(per_minute) AS peak FROM (
  SELECT event_id, COUNT(*) AS per_minute FROM photos
   WHERE ${PAGE_IDS} AND taken_down_at IS NULL AND is_test = 0
   GROUP BY event_id, substr(created_at, 1, 16))
 GROUP BY event_id`

// The host statistics page's own `byQuarter` (`STATS_SQL`), grouped by event.
const PAGE_QUARTERS = `SELECT event_id,
       substr(created_at, 1, 14) ||
         printf('%02d', (CAST(substr(created_at, 15, 2) AS INTEGER) / 15) * 15) ||
         ':00.000Z' AS start,
       COUNT(*) AS total
  FROM photos
 WHERE ${PAGE_IDS} AND taken_down_at IS NULL AND is_test = 0
 GROUP BY event_id, start
 ORDER BY event_id, start`

const PAGE_GUESTS = `SELECT event_id, COUNT(*) AS total FROM guests
 WHERE ${PAGE_IDS} AND via_rsvp = 0 AND is_test = 0
 GROUP BY event_id`

const PAGE_SENDERS = `SELECT p.event_id AS event_id, COUNT(DISTINCT p.author_guest_id) AS total
  FROM photos p JOIN guests g ON g.id = p.author_guest_id
 WHERE p.${PAGE_IDS} AND p.taken_down_at IS NULL AND p.is_test = 0
   AND g.via_rsvp = 0 AND g.is_test = 0
 GROUP BY p.event_id`

const PAGE_REACTIONS = `SELECT r.event_id AS event_id, COUNT(*) AS total
  FROM reactions r JOIN photos p ON p.id = r.photo_id AND p.event_id = r.event_id
 WHERE r.${PAGE_IDS} AND p.taken_down_at IS NULL AND p.is_test = 0
 GROUP BY r.event_id`

const PAGE_INVITES = `SELECT event_id, language FROM guest_invites WHERE ${PAGE_IDS}`

interface MediaRow {
  readonly photos: number
  readonly host_photos: number
  readonly clips: number
  readonly host_clips: number
  readonly clip_duration_ms: number
}

interface GuestRow {
  readonly guests: number
  readonly telegram_guests: number
}

interface CursorRow {
  readonly created_at: string
  readonly id: string
}

type Stmt<Params extends object, Row> = Database.Statement<Params, Row>
type ById = { readonly ids: string }
type Counted = { readonly event_id: string; readonly total: number }

export class SqliteSiteClientStats implements SiteClientStatsReader {
  // Prepared once: a statement is compiled when the adapter is built, not on every request.
  private readonly clientExists: Stmt<{ clientId: string }, { id: string }>
  private readonly pageFirst: Stmt<{ clientId: string; limit: number }, { id: string }>
  private readonly pageAfter: Stmt<
    { clientId: string; cursorAt: string; cursorId: string; limit: number },
    { id: string }
  >
  private readonly cursor: Stmt<{ id: string; clientId: string }, CursorRow>
  private readonly totalMedia: Stmt<{ clientId: string }, MediaRow>
  private readonly totalSenders: Stmt<{ clientId: string }, { senders: number }>
  private readonly totalGuests: Stmt<{ clientId: string }, GuestRow>
  private readonly totalReactions: Stmt<{ clientId: string }, { reactions: number }>
  private readonly totalLocales: Stmt<
    { clientId: string; metrics: string },
    { metric: string; total: number }
  >
  private readonly pageClips: Stmt<ById, Counted>
  private readonly pagePeak: Stmt<ById, { event_id: string; peak: number }>
  private readonly pageQuarters: Stmt<ById, { event_id: string; start: string; total: number }>
  private readonly pageGuests: Stmt<ById, Counted>
  private readonly pageSenders: Stmt<ById, Counted>
  private readonly pageReactions: Stmt<ById, Counted>
  private readonly pageInvites: Stmt<ById, { event_id: string; language: string }>

  constructor(db: Db) {
    this.clientExists = db.prepare(CLIENT_EXISTS)
    this.pageFirst = db.prepare(EVENT_PAGE_FIRST)
    this.pageAfter = db.prepare(EVENT_PAGE_AFTER)
    this.cursor = db.prepare(EVENT_CURSOR)
    this.totalMedia = db.prepare(TOTAL_MEDIA)
    this.totalSenders = db.prepare(TOTAL_SENDERS)
    this.totalGuests = db.prepare(TOTAL_GUESTS)
    this.totalReactions = db.prepare(TOTAL_REACTIONS)
    this.totalLocales = db.prepare(TOTAL_LOCALES)
    this.pageClips = db.prepare(PAGE_CLIPS)
    this.pagePeak = db.prepare(PAGE_PEAK)
    this.pageQuarters = db.prepare(PAGE_QUARTERS)
    this.pageGuests = db.prepare(PAGE_GUESTS)
    this.pageSenders = db.prepare(PAGE_SENDERS)
    this.pageReactions = db.prepare(PAGE_REACTIONS)
    this.pageInvites = db.prepare(PAGE_INVITES)
  }

  async read(clientId: ClientId, page: SitePageRequest<EventId>): Promise<SiteClientStats | null> {
    if (!Number.isSafeInteger(page.limit) || page.limit < 1) {
      throw new RangeError(
        `SiteClientStatsReader requires a positive integer limit, got ${page.limit}`,
      )
    }
    if (this.clientExists.get({ clientId }) === undefined) return null

    const media = this.totalMedia.get({ clientId })
    const guests = this.totalGuests.get({ clientId })
    const counted = new Map<string, number>()
    for (const row of this.totalLocales.all({
      clientId,
      metrics: JSON.stringify(GUEST_LOCALE_METRICS),
    })) {
      counted.set(row.metric, row.total)
    }

    const totals: SiteClientTotals = {
      photos: media?.photos ?? 0,
      hostPhotos: media?.host_photos ?? 0,
      clips: media?.clips ?? 0,
      hostClips: media?.host_clips ?? 0,
      clipDurationMs: media?.clip_duration_ms ?? 0,
      guests: guests?.guests ?? 0,
      telegramGuests: guests?.telegram_guests ?? 0,
      senders: this.totalSenders.get({ clientId })?.senders ?? 0,
      reactions: this.totalReactions.get({ clientId })?.reactions ?? 0,
      guestLocales: guestLocaleCounts(counted),
    }

    return { totals, events: this.eventsOfPage(this.pageIds(clientId, page)) }
  }

  private pageIds(clientId: string, page: SitePageRequest<EventId>): readonly string[] {
    if (page.after === undefined) {
      return this.pageFirst.all({ clientId, limit: page.limit }).map((row) => row.id)
    }
    const cursor = this.cursor.get({ id: page.after, clientId })
    if (cursor === undefined) return []
    return this.pageAfter
      .all({ clientId, cursorAt: cursor.created_at, cursorId: cursor.id, limit: page.limit })
      .map((row) => row.id)
  }

  /** The figures of every event of the page, from one grouped statement per figure. */
  private eventsOfPage(ids: readonly string[]): readonly SiteEventStats[] {
    if (ids.length === 0) return []
    const params = { ids: JSON.stringify(ids) }
    const counts = (rows: readonly Counted[]): ReadonlyMap<string, number> =>
      new Map(rows.map((row) => [row.event_id, row.total]))

    const clips = counts(this.pageClips.all(params))
    const guests = counts(this.pageGuests.all(params))
    const senders = counts(this.pageSenders.all(params))
    const reactions = counts(this.pageReactions.all(params))
    const peaks = new Map(this.pagePeak.all(params).map((row) => [row.event_id, row.peak]))
    const languages = new Map(
      this.pageInvites.all(params).map((row) => [row.event_id, row.language]),
    )
    const quarters = new Map<string, { start: Date; count: number }[]>()
    for (const row of this.pageQuarters.all(params)) {
      const list = quarters.get(row.event_id) ?? []
      list.push({ start: fromIsoText(row.start), count: row.total })
      quarters.set(row.event_id, list)
    }

    return ids.map((id) => {
      const rhythm = rhythmWindow(quarters.get(id) ?? [])
      const language = languages.get(id)
      return {
        eventId: asEventId(id),
        clips: clips.get(id) ?? 0,
        guests: guests.get(id) ?? 0,
        senders: senders.get(id) ?? 0,
        reactions: reactions.get(id) ?? 0,
        peakPerMinute: peaks.get(id) ?? 0,
        invitationLanguage: language !== undefined && isClientLocale(language) ? language : null,
        rhythmStart: rhythm.start,
        rhythm: rhythm.counts,
      }
    })
  }
}

/** The grouped per-page statements, exported for the test that reads their query plans. */
export const SITE_CLIENT_STATS_PAGE_SQL = {
  clips: PAGE_CLIPS,
  peak: PAGE_PEAK,
  quarters: PAGE_QUARTERS,
  guests: PAGE_GUESTS,
  senders: PAGE_SENDERS,
  reactions: PAGE_REACTIONS,
  invites: PAGE_INVITES,
} as const
