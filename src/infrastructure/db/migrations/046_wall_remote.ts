import type { Migration } from '../migrator'

/**
 * The wall remote control (spec 40, ADR 0023): a state of the wall that the server holds, so that
 * every projector obeys the same hand.
 *
 * - **`event_wall_remote`**: one row per event, created at the first order and erased when the
 *   event leaves `live`. `paused_at` is when the pause began (`NULL` = not paused; a pause has **no
 *   expiry**, it lasts until someone resumes). The featured photograph and the hidden QR card are
 *   **"until" instants**, not booleans: they put themselves out, a restart changes nothing, and two
 *   projectors with different clocks change state on the same second of the server (the principle of
 *   `announcementPhase.ts`). `featured_photo_id` is `ON DELETE SET NULL`: every way a photograph
 *   goes (retention, a guest's erasure) clears the featured photograph without a line of code.
 * - **`event_announcements.ended_at`**: the instant a host cut an announcement short. `NULL` for every
 *   announcement that exists. It touches neither `at` nor the duration, so a relaunch keeps the
 *   original duration; the phase rule says `over` from `ended_at` on.
 */
export const migration046: Migration = {
  id: 46,
  name: 'wall_remote',
  sql: `
      CREATE TABLE IF NOT EXISTS event_wall_remote (
        event_id          TEXT PRIMARY KEY REFERENCES events (id) ON DELETE CASCADE,
        paused_at         TEXT,
        featured_photo_id TEXT REFERENCES photos (id) ON DELETE SET NULL,
        featured_until    TEXT,
        qr_hidden_until   TEXT,
        updated_at        TEXT NOT NULL
      );

      -- The foreign key's lookup: a photograph's erasure finds the row that features it.
      CREATE INDEX IF NOT EXISTS idx_event_wall_remote_photo
        ON event_wall_remote (featured_photo_id)
        WHERE featured_photo_id IS NOT NULL;

      ALTER TABLE event_announcements ADD COLUMN ended_at TEXT;
  `,
}
