import type { SiteMetricsDaily } from '../../application/ports/siteMetricsDaily'
import type { DailyDiskReading } from '../../domain/site/diskProjection'
import type { Db } from './connection'
import { toIsoText } from './rowMapping'

/**
 * `site_metrics_daily` (migration 051): one row per UTC day with the media disk's used and free bytes.
 * A day and two byte counts, nothing else; the upsert keeps one row per day.
 */
export class SqliteSiteMetricsDaily implements SiteMetricsDaily {
  constructor(private readonly db: Db) {}

  async record(reading: DailyDiskReading, recordedAt: Date): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO site_metrics_daily (day, media_used_bytes, media_free_bytes, recorded_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT (day) DO UPDATE SET media_used_bytes = excluded.media_used_bytes,
                                         media_free_bytes = excluded.media_free_bytes,
                                         recorded_at = excluded.recorded_at`,
      )
      .run(reading.day, reading.usedBytes, reading.freeBytes, toIsoText(recordedAt))
  }

  async recent(days: number): Promise<readonly DailyDiskReading[]> {
    const rows = this.db
      .prepare(
        `SELECT day, media_used_bytes AS usedBytes, media_free_bytes AS freeBytes
           FROM site_metrics_daily ORDER BY day DESC LIMIT ?`,
      )
      .all(days) as DailyDiskReading[]
    return rows.reverse()
  }

  async purgeBefore(day: string): Promise<number> {
    return this.db.prepare(`DELETE FROM site_metrics_daily WHERE day < ?`).run(day).changes
  }
}
