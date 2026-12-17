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
import type { Db } from './connection'
import { fromIsoText } from './rowMapping'
import { STATS_SQL } from './sqliteEventStatsRepository'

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

const TOTAL_MEDIA = `SELECT COALESCE(SUM(p.media_kind = 'photo'), 0)                                  AS photos,
       COALESCE(SUM(p.media_kind = 'photo' AND p.author_user_id IS NOT NULL), 0)      AS host_photos,
       COALESCE(SUM(p.media_kind = 'clip'), 0)                                        AS clips,
       COALESCE(SUM(CASE WHEN p.media_kind = 'clip' THEN p.duration_ms END), 0)       AS clip_duration_ms,
       COUNT(DISTINCT p.author_guest_id)                                              AS senders
  FROM photos p JOIN events e ON e.id = p.event_id
 WHERE e.client_id = :clientId AND p.taken_down_at IS NULL AND p.is_test = 0`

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

const EVENT_CLIPS = `SELECT COUNT(*) AS total FROM photos
 WHERE event_id = ? AND media_kind = 'clip' AND taken_down_at IS NULL AND is_test = 0`

const EVENT_PEAK = `SELECT COALESCE(MAX(per_minute), 0) AS peak FROM (
  SELECT COUNT(*) AS per_minute FROM photos
   WHERE event_id = ? AND taken_down_at IS NULL AND is_test = 0
   GROUP BY substr(created_at, 1, 16))`

const EVENT_INVITE_LANGUAGE = `SELECT language FROM guest_invites WHERE event_id = ?`

interface MediaRow {
  readonly photos: number
  readonly host_photos: number
  readonly clips: number
  readonly clip_duration_ms: number
  readonly senders: number
}

interface GuestRow {
  readonly guests: number
  readonly telegram_guests: number
}

interface CursorRow {
  readonly created_at: string
  readonly id: string
}

export class SqliteSiteClientStats implements SiteClientStatsReader {
  constructor(private readonly db: Db) {}

  async read(clientId: ClientId, page: SitePageRequest<EventId>): Promise<SiteClientStats | null> {
    if (!Number.isSafeInteger(page.limit) || page.limit < 1) {
      throw new RangeError(
        `SiteClientStatsReader requires a positive integer limit, got ${page.limit}`,
      )
    }
    const { db } = this
    if (db.prepare(CLIENT_EXISTS).get({ clientId }) === undefined) return null

    const media = db.prepare<{ clientId: string }, MediaRow>(TOTAL_MEDIA).get({ clientId })
    const guests = db.prepare<{ clientId: string }, GuestRow>(TOTAL_GUESTS).get({ clientId })
    const reactions = db
      .prepare<{ clientId: string }, { reactions: number }>(TOTAL_REACTIONS)
      .get({ clientId })
    const counted = new Map<string, number>()
    for (const row of db
      .prepare<{ clientId: string; metrics: string }, { metric: string; total: number }>(
        TOTAL_LOCALES,
      )
      .all({ clientId, metrics: JSON.stringify(GUEST_LOCALE_METRICS) })) {
      counted.set(row.metric, row.total)
    }

    const totals: SiteClientTotals = {
      photos: media?.photos ?? 0,
      hostPhotos: media?.host_photos ?? 0,
      clips: media?.clips ?? 0,
      clipDurationMs: media?.clip_duration_ms ?? 0,
      guests: guests?.guests ?? 0,
      telegramGuests: guests?.telegram_guests ?? 0,
      senders: media?.senders ?? 0,
      reactions: reactions?.reactions ?? 0,
      guestLocales: guestLocaleCounts(counted),
    }

    return { totals, events: this.pageIds(clientId, page).map((id) => this.eventStats(id)) }
  }

  private pageIds(clientId: string, page: SitePageRequest<EventId>): readonly string[] {
    const { db } = this
    if (page.after === undefined) {
      return db
        .prepare<{ clientId: string; limit: number }, { id: string }>(EVENT_PAGE_FIRST)
        .all({ clientId, limit: page.limit })
        .map((row) => row.id)
    }
    const cursor = db
      .prepare<{ id: string; clientId: string }, CursorRow>(EVENT_CURSOR)
      .get({ id: page.after, clientId })
    if (cursor === undefined) return []
    return db
      .prepare<
        { clientId: string; cursorAt: string; cursorId: string; limit: number },
        { id: string }
      >(EVENT_PAGE_AFTER)
      .all({ clientId, cursorAt: cursor.created_at, cursorId: cursor.id, limit: page.limit })
      .map((row) => row.id)
  }

  private eventStats(eventId: string): SiteEventStats {
    const { db } = this
    const clips = db.prepare<[string], { total: number }>(EVENT_CLIPS).get(eventId)
    const peak = db.prepare<[string], { peak: number }>(EVENT_PEAK).get(eventId)
    const guests = db.prepare<[string], { joined: number }>(STATS_SQL.guests).get(eventId)
    const senders = db.prepare<[string], { total: number }>(STATS_SQL.senders).get(eventId)
    let reactions = 0
    for (const row of db
      .prepare<[string, string], { total: number }>(STATS_SQL.reactions)
      .all(eventId, eventId)) {
      reactions += row.total
    }
    const quarters = db
      .prepare<[string], { start: string; total: number }>(STATS_SQL.byQuarter)
      .all(eventId)
      .map((row) => ({ start: fromIsoText(row.start), count: row.total }))
    const language = db
      .prepare<[string], { language: string }>(EVENT_INVITE_LANGUAGE)
      .get(eventId)?.language
    const rhythm = rhythmWindow(quarters)

    return {
      eventId: asEventId(eventId),
      clips: clips?.total ?? 0,
      guests: guests?.joined ?? 0,
      senders: senders?.total ?? 0,
      reactions,
      peakPerMinute: peak?.peak ?? 0,
      invitationLanguage: language !== undefined && isClientLocale(language) ? language : null,
      rhythmStart: rhythm.start,
      rhythm: rhythm.counts,
    }
  }
}
