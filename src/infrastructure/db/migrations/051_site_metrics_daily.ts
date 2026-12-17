import type { Migration } from '../migrator'

/**
 * The operator's server monitor (spec 44, section 3.6): one reading of the media disk a day, the only
 * history of that page that survives a restart. `day` is a UTC calendar day (`YYYY-MM-DD`),
 * `media_used_bytes` is what the disk holds (its total minus the space free for the application) and
 * `media_free_bytes` what is free for it, so the page can draw 30 days and say when the disk fills up.
 * No path, no name, no identifier: a day and two byte counts. The timer writes the first sample of each
 * day with an upsert and forgets the days older than 400.
 *
 * The second statement is for the same page: its clip queue counts the clips that ended in the last
 * day, which would otherwise scan every clip the box has ever received. The third is for spec 44's
 * instance statistics (`/api/site/stats`), which filter `photos` by `created_at` across every event.
 */
export const migration051: Migration = {
  id: 51,
  name: 'site_metrics_daily',
  sql: `
      CREATE TABLE IF NOT EXISTS site_metrics_daily (
        day              TEXT    PRIMARY KEY CHECK (length(day) = 10),
        media_used_bytes INTEGER NOT NULL CHECK (media_used_bytes >= 0),
        media_free_bytes INTEGER NOT NULL CHECK (media_free_bytes >= 0),
        recorded_at      TEXT    NOT NULL
      );

      -- Partial on the two ended statuses, so that it cannot be picked for the worker's claim of what is
      -- queued (status = 'queued' ORDER BY not_before), which has its own partial index.
      CREATE INDEX IF NOT EXISTS idx_clip_jobs_ended
        ON clip_jobs (updated_at)
        WHERE status IN ('done', 'failed');

      CREATE INDEX IF NOT EXISTS idx_photos_created_at ON photos (created_at);
  `,
}
