import type { Migration } from '../migrator'

/**
 * **One date per evening** (spec 54, 2A). The event and its invitation each had a start; from here the event's
 * is the only one, with its zone, its end, whether an hour is known, and when it was last saved.
 *
 * 1. `events` gains `ends_at`, `time_zone`, `date_saved_at` and `start_time_known` (0: the start only names a day).
 * 2. An invitation's start that is **exactly** the event's own, with no end, is the noon the create form chose
 *    and the invitation form copied back: **no hour is known**. The change tracking of those (`mailed_details`)
 *    is brought to the day alone, as `trackedDetails` now reads it, so that no later save sees an hour that
 *    moved. Only when the trace is that of the current date.
 * 3. Where the invitation has a start (and its zone), **it wins**: it is what the guests were told, and the only
 *    date the host could correct.
 * 4. A dated event whose invitation gave no date (or that has none) now rules that date: its replies and
 *    households are kept 60 days from the upgrade at least (`date_saved_at`).
 * 5. The invitation's three date columns and their index go; an index on `events.starts_at` replaces it.
 *
 * **It writes no `details_changed_at`: the upgrade alone mails no guest.** Columns are dropped: going back is
 * restoring a backup.
 */
export const migration063: Migration = {
  id: 63,
  name: 'one_evening_date',
  sql: `
      ALTER TABLE events ADD COLUMN ends_at TEXT;
      ALTER TABLE events ADD COLUMN time_zone TEXT;
      ALTER TABLE events ADD COLUMN date_saved_at TEXT;
      ALTER TABLE events ADD COLUMN start_time_known INTEGER NOT NULL DEFAULT 0
        CHECK (start_time_known IN (0, 1));

      UPDATE guest_invites
         SET mailed_details = json_set(
               mailed_details,
               '$.startsAt', substr(json_extract(mailed_details, '$.startsLocal'), 1, 10),
               '$.startsLocal', substr(json_extract(mailed_details, '$.startsLocal'), 1, 10))
       WHERE json_extract(mailed_details, '$.startsAt') = starts_at
         AND json_extract(mailed_details, '$.startsLocal') IS NOT NULL
         AND ends_at IS NULL
         AND starts_at = (SELECT e.starts_at FROM events e WHERE e.id = guest_invites.event_id);

      UPDATE events
         SET starts_at = g.starts_at,
             ends_at = g.ends_at,
             time_zone = g.time_zone,
             start_time_known =
               CASE WHEN g.starts_at = events.starts_at AND g.ends_at IS NULL THEN 0 ELSE 1 END
        FROM guest_invites g
       WHERE g.event_id = events.id AND g.starts_at IS NOT NULL AND g.time_zone IS NOT NULL;

      UPDATE events
         SET date_saved_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE starts_at IS NOT NULL
         AND id NOT IN (SELECT event_id FROM guest_invites
                         WHERE starts_at IS NOT NULL AND time_zone IS NOT NULL);

      DROP INDEX IF EXISTS idx_guest_invites_starts_at;
      ALTER TABLE guest_invites DROP COLUMN starts_at;
      ALTER TABLE guest_invites DROP COLUMN ends_at;
      ALTER TABLE guest_invites DROP COLUMN time_zone;
      CREATE INDEX IF NOT EXISTS idx_events_starts_at ON events (starts_at) WHERE starts_at IS NOT NULL;
  `,
}
