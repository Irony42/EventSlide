import type { ServerFacts, ServerFactsReader } from '../../application/ports/serverFacts'
import type { Db } from './connection'
import { toIsoText } from './rowMapping'

/**
 * `ServerFactsReader` over SQLite (spec 44, sections 3.3 and 3.4): a handful of `COUNT`s the server
 * monitor reads every ten seconds. **Every statement selects a number and nothing else**: no id, no
 * name, no title of a Telegram group, no address of a push endpoint can leave this file, and the
 * operator's own events are left out (`users.site_role <> 'operator'`).
 *
 * Cheap on purpose, because the page asks again every ten seconds: the clip queue reads the partial
 * `idx_clip_jobs_due` / `idx_clip_jobs_active` indexes and the (status, updated_at) one of migration 051;
 * the others count small tables.
 *
 * "Late" Telegram media are the ones still `queued` that were due more than five minutes ago.
 */
export const TELEGRAM_LATE_AFTER_MS = 5 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

const CLIPS_SQL = `
SELECT COALESCE(SUM(status = 'running'), 0) AS converting,
       COALESCE(SUM(status = 'queued'), 0) AS queued
  FROM clip_jobs
 WHERE status IN ('queued', 'running')`

const CLIPS_ENDED_SQL = `
SELECT COALESCE(SUM(status = 'failed'), 0) AS failed,
       AVG(CASE WHEN status = 'done'
                THEN (julianday(updated_at) - julianday(created_at)) * 86400.0 END) AS average_seconds
  FROM clip_jobs
 WHERE status IN ('done', 'failed') AND updated_at >= :since`

const LIVE_EVENTS_SQL = `
SELECT COUNT(*) AS n
  FROM events e
  JOIN users o ON o.id = e.owner_id
 WHERE e.status = 'live' AND o.site_role <> 'operator'`

const PUSH_SQL = `SELECT COUNT(*) AS n FROM push_subscriptions`

const TELEGRAM_GROUPS_SQL = `
SELECT COUNT(*) AS n FROM channel_bindings WHERE channel = 'telegram' AND unbound_at IS NULL`

const TELEGRAM_LATE_SQL = `
SELECT COUNT(*) AS n
  FROM channel_media_jobs
 WHERE channel = 'telegram' AND status = 'queued' AND available_at <= :before`

interface Count {
  readonly n: number
}

export class SqliteServerFacts implements ServerFactsReader {
  constructor(private readonly db: Db) {}

  async read(now: Date): Promise<ServerFacts> {
    const since = toIsoText(new Date(now.getTime() - DAY_MS))
    const before = toIsoText(new Date(now.getTime() - TELEGRAM_LATE_AFTER_MS))
    const active = this.db.prepare<[], { converting: number; queued: number }>(CLIPS_SQL).get() as {
      converting: number
      queued: number
    }
    const ended = this.db
      .prepare<{ since: string }, { failed: number; average_seconds: number | null }>(
        CLIPS_ENDED_SQL,
      )
      .get({ since }) as { failed: number; average_seconds: number | null }
    const count = (sql: string, params: Record<string, string> = {}): number =>
      (this.db.prepare<Record<string, string>, Count>(sql).get(params) as Count).n

    return {
      clips: {
        converting: active.converting,
        queued: active.queued,
        averageSeconds:
          ended.average_seconds === null ? null : Math.max(0, Math.round(ended.average_seconds)),
        failed24h: ended.failed,
      },
      liveEvents: count(LIVE_EVENTS_SQL),
      pushSubscriptions: count(PUSH_SQL),
      telegramGroups: count(TELEGRAM_GROUPS_SQL),
      telegramLate: count(TELEGRAM_LATE_SQL, { before }),
    }
  }
}
