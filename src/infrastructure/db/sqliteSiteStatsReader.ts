import type { SiteStatsQuery, SiteStatsReader } from '../../application/ports/siteStatsReader'
import { REACTION_KINDS } from '../../domain/reactions/reactionKind'
import {
  type EventSizeRow,
  type HourCount,
  type LocaleCounts,
  type MediaTotals,
  type ReactionCounts,
  type SignupCounts,
  type SiteStatsRaw,
  type StatsWindow,
} from '../../domain/site/instanceStats'
import { SIGNUP_STATUSES } from '../../domain/signups/signupRequest'
import {
  GUEST_LOCALES,
  GUEST_LOCALE_METRICS,
  type GuestLocale,
} from '../../domain/stats/statsMetric'
import type { Db } from './connection'
import { fromIsoText, toIsoText } from './rowMapping'

/**
 * `SiteStatsReader` over SQLite (spec 44, section 4): grouped aggregates over tables the product
 * already writes. **No column and no table is added for it**, and no statement selects a name, a
 * caption, an address, a slug or an id into the answer: what leaves this file is counts, sums, and
 * instants. The statements are exported for the query-plan test.
 *
 * Two rules every statement shares:
 * - it starts from {@link WITH_EV}, the events whose owner is not an operator (`site_role`), and
 *   reaches `photos`, `guests`, `reactions` and the counters through their `event_id` prefix, so
 *   no statement scans a big table. `CROSS JOIN` pins that order for the planner;
 * - the media it counts are not the rehearsal's (`is_test = 0`) and not taken down; the one
 *   statement that counts the latter says so ({@link FATE}).
 *
 * `created_at` and friends are ISO text, so `>=` and `<` against an ISO bound are date tests.
 * `photos` has no index on its own `created_at`: a figure over a period reads the photographs of
 * every event, through their `(event_id, ...)` index. Adding one would be a migration; at a few
 * hundred thousand rows this is milliseconds, and the page is the operator's, not a hot path.
 *
 * **Not here, because the database cannot answer reliably:** bytes served by archive downloads, the
 * events purged in a period and the bytes that freed (no journal of a purge), and the events due to
 * be purged within 7 days (the retention is a client ceiling and an event setting, not a column).
 */

const WITH_EV = `WITH ev AS MATERIALIZED (SELECT e.id AS id, e.settings AS settings, e.created_at AS created_at,
                        e.status AS status, e.quota_bytes AS quota_bytes,
                        e.purge_held_at AS purge_held_at
                   FROM events e JOIN users o ON o.id = e.owner_id
                  WHERE o.site_role <> 'operator') `

/** The window on a column: `:since` may be null (from the start), `:until` is exclusive. */
const within = (column: string): string =>
  `(:since IS NULL OR ${column} >= :since) AND ${column} < :until`

const MEDIA = `p.is_test = 0 AND p.taken_down_at IS NULL AND ${within('p.created_at')}`

const FROM_MEDIA = `FROM ev CROSS JOIN photos p ON p.event_id = ev.id AND p.is_test = 0`

/**
 * The UTC days the counters of a window cover. A counter is kept per UTC day, so it cannot be cut inside a day:
 * the first day is left out when the window starts part-way through it (the figure is then a little short, never
 * longer than the media figures), and the last day is the one the window ends in, the whole of which has passed.
 */
const counterDays = (window: StatsWindow): { sinceDay: string | null; untilDay: string } => {
  const dayOf = (at: Date): string => toIsoText(at).slice(0, 10)
  const midnight = (at: Date): boolean => at.getTime() % 86_400_000 === 0
  const first =
    window.since === null
      ? null
      : dayOf(midnight(window.since) ? window.since : new Date(window.since.getTime() + 86_400_000))
  const last = midnight(window.until) ? new Date(window.until.getTime() - 86_400_000) : window.until
  return { sinceDay: first, untilDay: dayOf(last) }
}

const STATEMENTS = {
  media: `SELECT COALESCE(SUM(p.media_kind = 'photo'), 0) AS photos,
                 COALESCE(SUM(p.media_kind = 'clip'), 0) AS clips,
                 COALESCE(SUM(CASE WHEN p.media_kind = 'clip' THEN p.duration_ms END), 0) AS clip_ms,
                 COALESCE(SUM(CASE WHEN p.media_kind = 'photo' THEN p.byte_size END), 0) AS photo_bytes,
                 COALESCE(SUM(CASE WHEN p.media_kind = 'clip' THEN p.byte_size END), 0) AS clip_bytes,
                 COUNT(DISTINCT p.author_guest_id) AS senders,
                 COALESCE(SUM(p.highlighted_at IS NOT NULL), 0) AS highlighted
            ${FROM_MEDIA} WHERE ${MEDIA}`,
  held: `SELECT COUNT(*) AS held FROM (
           SELECT ev.id ${FROM_MEDIA}
            WHERE p.author_guest_id IS NOT NULL AND ${MEDIA}
            GROUP BY ev.id HAVING COUNT(*) >= :finishedMinPhotos)`,
  arrivals: `SELECT COUNT(*) AS arrived, COALESCE(SUM(g.channel IS NOT NULL), 0) AS via_channel
               FROM ev CROSS JOIN guests g ON g.event_id = ev.id
              WHERE g.via_rsvp = 0 AND g.is_test = 0 AND ${within('g.joined_at')}`,
  reactions: `SELECT r.kind AS kind, COUNT(*) AS total
                FROM ev CROSS JOIN reactions r ON r.event_id = ev.id
                JOIN photos p ON p.id = r.photo_id AND p.event_id = r.event_id
               WHERE p.is_test = 0 AND p.taken_down_at IS NULL AND ${within('r.created_at')}
               GROUP BY r.kind`,
  events: `SELECT SUM(p.author_guest_id IS NOT NULL) AS guest_photos, SUM(p.byte_size) AS bytes,
                  (SELECT COUNT(*) FROM guests g
                    WHERE g.event_id = ev.id AND g.via_rsvp = 0 AND g.is_test = 0) AS guests
             ${FROM_MEDIA} WHERE ${MEDIA}
            GROUP BY ev.id HAVING SUM(p.author_guest_id IS NOT NULL) >= 1`,
  // `created_at` is `2026-06-20T21:14:59.000Z`: 13 characters are the date and the hour, 16 the minute.
  hourly: `SELECT substr(p.created_at, 1, 13) AS hour,
                  SUM(p.media_kind = 'photo') AS photos, SUM(p.media_kind = 'clip') AS clips
             ${FROM_MEDIA} WHERE ${MEDIA} GROUP BY hour ORDER BY hour`,
  peak: `SELECT substr(p.created_at, 1, 16) AS minute, COUNT(*) AS total
           ${FROM_MEDIA} WHERE ${MEDIA} GROUP BY minute ORDER BY total DESC, minute LIMIT 1`,
  origin: `SELECT COALESCE(SUM(p.author_user_id IS NOT NULL), 0) AS host,
                  COALESCE(SUM(g.channel IS NOT NULL), 0) AS channel,
                  COALESCE(SUM(g.id IS NOT NULL AND g.channel IS NULL), 0) AS app
             -- is_test = 0 comes with FROM_MEDIA
             ${FROM_MEDIA} LEFT JOIN guests g ON g.id = p.author_guest_id WHERE ${MEDIA}`,
  // The one statement that reads what the operator took down: it counts it, and nothing else.
  fate: `SELECT COALESCE(SUM(p.taken_down_at IS NULL AND p.status = 'published'), 0) AS published,
                COALESCE(SUM(p.taken_down_at IS NULL AND p.status = 'pending'), 0) AS pending,
                COALESCE(SUM(p.taken_down_at IS NULL AND p.status = 'rejected'), 0) AS rejected,
                COALESCE(SUM(p.taken_down_at IS NULL AND p.status = 'hidden'), 0) AS hidden,
                COALESCE(SUM(p.taken_down_at IS NOT NULL), 0) AS taken_down
           ${FROM_MEDIA} WHERE p.is_test = 0 AND ${within('p.created_at')}`,
  moderation: `SELECT COALESCE(SUM(COALESCE(json_extract(ev.settings, '$.moderation'), 'manual') = 'manual'), 0) AS manual,
                      COALESCE(SUM(json_extract(ev.settings, '$.moderation') = 'auto'), 0) AS auto
                 FROM ev WHERE ${within('ev.created_at')}`,
  counters: `SELECT k.metric AS metric, COALESCE(SUM(k.value), 0) AS total
               FROM ev CROSS JOIN event_stats_counters k ON k.event_id = ev.id
              WHERE (:sinceDay IS NULL OR k.day >= :sinceDay) AND k.day <= :untilDay
              GROUP BY k.metric`,
  anyGuestLocale: `SELECT 1 AS found
                     FROM ev CROSS JOIN event_stats_counters k ON k.event_id = ev.id
                    WHERE k.metric IN (${GUEST_LOCALE_METRICS.map((metric) => `'${metric}'`).join(', ')})
                    LIMIT 1`,
  hostLocales: `SELECT c.mail_locale AS locale, COUNT(*) AS total FROM clients c
                 WHERE NOT EXISTS (SELECT 1 FROM client_members m JOIN users u ON u.id = m.user_id
                                    WHERE m.client_id = c.id AND u.site_role = 'operator')
                   AND ${within('c.created_at')}
                 GROUP BY c.mail_locale`,
  inviteLocales: `SELECT i.language AS locale, COUNT(*) AS total
                    FROM ev CROSS JOIN guest_invites i ON i.event_id = ev.id
                   WHERE ${within('ev.created_at')} GROUP BY i.language`,
  signups: `SELECT locale, status, COUNT(*) AS total FROM signup_requests
             WHERE ${within('created_at')} GROUP BY locale, status`,
  missions: `SELECT COUNT(*) AS total,
                    COALESCE(SUM(EXISTS (SELECT 1 FROM event_missions m WHERE m.event_id = ev.id)), 0) AS with_missions
               FROM ev WHERE ${within('ev.created_at')}`,
  missionPhotos: `SELECT COUNT(*) AS total ${FROM_MEDIA} WHERE p.mission_id IS NOT NULL AND ${MEDIA}`,
  guestbook: `SELECT COUNT(*) AS words, COUNT(DISTINCT ev.id) AS events,
                     COALESCE(SUM(EXISTS (SELECT 1 FROM guestbook_voices v
                                           WHERE v.entry_id = b.id AND v.state = 'ready')), 0) AS voices
                FROM ev CROSS JOIN guestbook_entries b ON b.event_id = ev.id
               WHERE b.status = 'published' AND b.taken_down_at IS NULL AND ${within('b.created_at')}`,
  invitationsOpen: `SELECT COUNT(*) AS total
                      FROM ev CROSS JOIN guest_invites i ON i.event_id = ev.id
                     WHERE i.enabled = 1 AND ${within('ev.created_at')}`,
  rsvps: `SELECT COALESCE(SUM(r.answer = 'yes'), 0) AS yes, COALESCE(SUM(r.answer = 'no'), 0) AS no
            FROM ev CROSS JOIN guest_rsvps r ON r.event_id = ev.id
           WHERE ${within('r.created_at')}`,
  households: `SELECT COUNT(*) AS total
                 FROM ev CROSS JOIN guest_households h ON h.event_id = ev.id
                WHERE ${within('h.created_at')}`,
  announcements: `SELECT COUNT(*) AS total
                    FROM ev CROSS JOIN event_announcements a ON a.event_id = ev.id
                   WHERE ${within('a.created_at')}`,
  remote: `SELECT COUNT(*) AS total
             FROM ev CROSS JOIN event_wall_remote w ON w.event_id = ev.id
            WHERE ${within('w.updated_at')}`,
  shareLinks: `SELECT COUNT(*) AS total
                 FROM ev CROSS JOIN share_links s ON s.event_id = ev.id
                WHERE s.revoked_at IS NULL AND s.expires_at > :until`,
  books: `SELECT COALESCE(SUM(b.requested_at >= COALESCE(:since, '') AND b.requested_at < :until), 0) AS requested,
                 COALESCE(SUM(b.status = 'done' AND b.done_at >= COALESCE(:since, '') AND b.done_at < :until), 0) AS ready
            FROM ev CROSS JOIN album_books b ON b.event_id = ev.id`,
  reels: `SELECT COUNT(*) AS total
            FROM ev CROSS JOIN highlight_reels h ON h.event_id = ev.id
           WHERE h.status = 'done' AND ${within('h.updated_at')}`,
  purgeHeld: `SELECT COUNT(*) AS total FROM ev WHERE ev.purge_held_at IS NOT NULL`,
  clients: `SELECT COUNT(*) AS total,
                   COALESCE(SUM(${within('c.created_at')}), 0) AS created,
                   COALESCE(SUM(c.suspended_at IS NOT NULL), 0) AS suspended
              FROM clients c
             WHERE NOT EXISTS (SELECT 1 FROM client_members m JOIN users u ON u.id = m.user_id
                                WHERE m.client_id = c.id AND u.site_role = 'operator')`,
  users: `SELECT COUNT(*) AS total,
                 COALESCE(SUM(u.last_login_at IS NOT NULL AND ${within('u.last_login_at')}), 0) AS seen,
                 COALESCE(SUM(EXISTS (SELECT 1 FROM user_totp t
                                       WHERE t.user_id = u.id AND t.confirmed_at IS NOT NULL)), 0) AS second_factor
            FROM users u WHERE u.site_role <> 'operator'`,
  eventsState: `SELECT COUNT(*) AS total, COALESCE(SUM(${within('ev.created_at')}), 0) AS created,
                       COALESCE(SUM(ev.status = 'live'), 0) AS live,
                       COALESCE(SUM(ev.quota_bytes), 0) AS promised
                  FROM ev`,
  // Deliberately includes taken-down media: this is disk use, not what was received.
  used: `SELECT COALESCE(SUM(p.byte_size), 0) AS total ${FROM_MEDIA}`,
  feedback: `SELECT COUNT(*) AS ratings, COALESCE(SUM(f.rating), 0) AS rating_sum
               FROM host_feedback f LEFT JOIN users u ON u.id = f.user_id
              WHERE f.status <> 'withdrawn' AND COALESCE(u.site_role, 'none') <> 'operator'
                AND ${within('f.created_at')}`,
  feedbackNew: `SELECT COUNT(*) AS total FROM host_feedback f LEFT JOIN users u ON u.id = f.user_id
                 WHERE f.status = 'new' AND COALESCE(u.site_role, 'none') <> 'operator'`,
} as const

/** Every statement starts from the materialised list of the events that count: small, and read once. */
export const SITE_STATS_SQL = Object.fromEntries(
  Object.entries(STATEMENTS).map(([name, sql]) => [name, WITH_EV + sql]),
) as Readonly<Record<keyof typeof STATEMENTS, string>>

type Params = Record<string, string | number | null>

export class SqliteSiteStatsReader implements SiteStatsReader {
  constructor(private readonly db: Db) {}

  private one<T>(sql: string, params: Params): T {
    const row = this.db.prepare<Params, T>(sql).get(params)
    if (row === undefined) throw new Error('an aggregate has no row')
    return row
  }

  private all<T>(sql: string, params: Params): T[] {
    return this.db.prepare<Params, T>(sql).all(params)
  }

  private windowParams = (window: StatsWindow): Params => ({
    since: window.since === null ? null : toIsoText(window.since),
    until: toIsoText(window.until),
  })

  /** The totals of a window, and its reactions by kind (read once, the total being their sum). */
  private totals(
    window: StatsWindow,
    finishedMinPhotos: number,
  ): { totals: MediaTotals; reactionRows: { kind: string; total: number }[] } {
    const params = this.windowParams(window)
    const media = this.one<{
      photos: number
      clips: number
      clip_ms: number
      photo_bytes: number
      clip_bytes: number
      senders: number
      highlighted: number
    }>(SITE_STATS_SQL.media, params)
    const held = this.one<{ held: number }>(SITE_STATS_SQL.held, { ...params, finishedMinPhotos })
    const arrivals = this.one<{ arrived: number; via_channel: number }>(
      SITE_STATS_SQL.arrivals,
      params,
    )
    const reactionRows = this.all<{ kind: string; total: number }>(SITE_STATS_SQL.reactions, params)
    const totals: MediaTotals = {
      photos: media.photos,
      clips: media.clips,
      clipMs: media.clip_ms,
      photoBytes: media.photo_bytes,
      clipBytes: media.clip_bytes,
      senders: media.senders,
      highlighted: media.highlighted,
      guestsArrived: arrivals.arrived,
      guestsChannel: arrivals.via_channel,
      reactions: reactionRows.reduce((sum, row) => sum + row.total, 0),
      eventsHeld: held.held,
    }
    return { totals, reactionRows }
  }

  async read({ window, previousWindow, finishedMinPhotos }: SiteStatsQuery): Promise<SiteStatsRaw> {
    if (!Number.isSafeInteger(finishedMinPhotos) || finishedMinPhotos < 1) {
      throw new RangeError(`finishedMinPhotos must be a positive integer, got ${finishedMinPhotos}`)
    }
    const params = this.windowParams(window)

    const { totals, reactionRows } = this.totals(window, finishedMinPhotos)
    const previous =
      previousWindow === null ? null : this.totals(previousWindow, finishedMinPhotos).totals

    const events: EventSizeRow[] = this.all<{
      guest_photos: number
      bytes: number
      guests: number
    }>(SITE_STATS_SQL.events, params).map((row) => ({
      guestPhotos: row.guest_photos,
      guests: row.guests,
      bytes: row.bytes,
    }))

    const hourly: HourCount[] = this.all<{ hour: string; photos: number; clips: number }>(
      SITE_STATS_SQL.hourly,
      params,
    ).map((row) => ({
      hour: fromIsoText(`${row.hour}:00:00.000Z`),
      photos: row.photos,
      clips: row.clips,
    }))

    const peakRow = this.db
      .prepare<Params, { minute: string; total: number }>(SITE_STATS_SQL.peak)
      .get(params)
    const origin = this.one<{ host: number; channel: number; app: number }>(
      SITE_STATS_SQL.origin,
      params,
    )
    const fate = this.one<{
      published: number
      pending: number
      rejected: number
      hidden: number
      taken_down: number
    }>(SITE_STATS_SQL.fate, params)
    const moderation = this.one<{ manual: number; auto: number }>(SITE_STATS_SQL.moderation, params)

    const counterRows = this.all<{ metric: string; total: number }>(
      SITE_STATS_SQL.counters,
      counterDays(window),
    )
    const counted = (metric: string): number =>
      counterRows.find((row) => row.metric === metric)?.total ?? 0
    const anyLocale =
      this.db.prepare<[], { found: number }>(SITE_STATS_SQL.anyGuestLocale).get() !== undefined

    const signupRows = this.all<{ locale: string; status: string; total: number }>(
      SITE_STATS_SQL.signups,
      params,
    )
    const perLocale = (rows: readonly { locale: string; total: number }[]): LocaleCounts =>
      Object.fromEntries(
        GUEST_LOCALES.map((locale: GuestLocale) => [
          locale,
          rows.filter((row) => row.locale === locale).reduce((sum, row) => sum + row.total, 0),
        ]),
      ) as LocaleCounts

    const reactionsByKind = Object.fromEntries(
      REACTION_KINDS.map((kind) => [
        kind,
        reactionRows.find((row) => row.kind === kind)?.total ?? 0,
      ]),
    ) as ReactionCounts

    const missions = this.one<{ total: number; with_missions: number }>(
      SITE_STATS_SQL.missions,
      params,
    )
    const guestbook = this.one<{ words: number; events: number; voices: number }>(
      SITE_STATS_SQL.guestbook,
      params,
    )
    const rsvps = this.one<{ yes: number; no: number }>(SITE_STATS_SQL.rsvps, params)
    const count = (sql: string, p: Params = params): number =>
      this.one<{ total: number }>(sql, p).total
    const books = this.one<{ requested: number; ready: number }>(SITE_STATS_SQL.books, params)
    const clients = this.one<{ total: number; created: number; suspended: number }>(
      SITE_STATS_SQL.clients,
      params,
    )
    const users = this.one<{ total: number; seen: number; second_factor: number }>(
      SITE_STATS_SQL.users,
      params,
    )
    const eventsState = this.one<{
      total: number
      created: number
      live: number
      promised: number
    }>(SITE_STATS_SQL.eventsState, params)
    const feedback = this.one<{ ratings: number; rating_sum: number }>(
      SITE_STATS_SQL.feedback,
      params,
    )

    return {
      totals,
      previous,
      events,
      hourly,
      peak: {
        perMinute: peakRow?.total ?? 0,
        at: peakRow === undefined ? null : fromIsoText(`${peakRow.minute}:00.000Z`),
      },
      refusals: {
        busy: counted('uploadBusy'),
        tooLarge: counted('uploadTooLarge'),
        quotaReached: counted('uploadQuotaReached'),
      },
      origin,
      fate: {
        published: fate.published,
        pending: fate.pending,
        rejected: fate.rejected,
        hidden: fate.hidden,
        takenDown: fate.taken_down,
      },
      moderation,
      languages: {
        hosts: perLocale(
          this.all<{ locale: string; total: number }>(SITE_STATS_SQL.hostLocales, params),
        ),
        invitations: perLocale(
          this.all<{ locale: string; total: number }>(SITE_STATS_SQL.inviteLocales, params),
        ),
        guests: anyLocale
          ? (Object.fromEntries(
              GUEST_LOCALES.map((locale) => [locale, counted(`guestLocale:${locale}`)]),
            ) as LocaleCounts)
          : null,
        signups: perLocale(signupRows),
      },
      evenings: {
        reactionsByKind,
        withMissions: missions.with_missions,
        withoutMissions: missions.total - missions.with_missions,
        missionPhotos: count(SITE_STATS_SQL.missionPhotos),
        guestbookWords: guestbook.words,
        guestbookVoices: guestbook.voices,
        eventsWithWords: guestbook.events,
        invitationsOpen: count(SITE_STATS_SQL.invitationsOpen),
        rsvpYes: rsvps.yes,
        rsvpNo: rsvps.no,
        households: count(SITE_STATS_SQL.households),
        announcements: count(SITE_STATS_SQL.announcements),
        remoteEvents: count(SITE_STATS_SQL.remote),
      },
      albums: {
        activeShareLinks: count(SITE_STATS_SQL.shareLinks, { until: params['until'] ?? null }),
        linkOpens: counted('galleryViews'),
        archiveDownloads: counted('galleryArchiveDownloads'),
        booksRequested: books.requested,
        booksReady: books.ready,
        reelsReady: count(SITE_STATS_SQL.reels),
        purgeHeld: count(SITE_STATS_SQL.purgeHeld, {}),
      },
      accounts: {
        clients: clients.total,
        clientsCreated: clients.created,
        clientsSuspended: clients.suspended,
        accounts: users.total,
        accountsSeen: users.seen,
        withSecondFactor: users.second_factor,
        events: eventsState.total,
        eventsCreated: eventsState.created,
        eventsLive: eventsState.live,
        ratings: feedback.ratings,
        ratingSum: feedback.rating_sum,
        feedbackNew: count(SITE_STATS_SQL.feedbackNew, {}),
        promisedBytes: eventsState.promised,
        usedBytes: count(SITE_STATS_SQL.used, {}),
        signups: Object.fromEntries(
          SIGNUP_STATUSES.map((status) => [
            status,
            signupRows
              .filter((row) => row.status === status)
              .reduce((sum, row) => sum + row.total, 0),
          ]),
        ) as SignupCounts,
      },
    }
  }
}
