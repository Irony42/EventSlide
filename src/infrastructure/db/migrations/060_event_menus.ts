import type { Migration } from '../migrator'

/**
 * The menu of an event (spec 52): what is served, as the host wrote it, for the table printouts and
 * the guest invitation page.
 *
 * - **A table of its own** (ADR 0031): saving a menu must not create the invitation row, which
 *   would turn the invitation screens to "configured"; and the event's `settings` is a flat list of
 *   switches, not a place for a list of courses.
 * - **`menu`**: the courses as JSON (`{ courses: [{ label, dishes }] }`); the domain reads it back
 *   leniently (`restoreEventMenu`). A menu with no course has no row.
 * - **`show_on_invite`**: whether the guest invitation page shows it. On by default.
 *
 * The primary key is `event_id`, so it also leads the index the cascade looks the row up by.
 * Deleting the event deletes its menu.
 */
export const migration060: Migration = {
  id: 60,
  name: 'event_menus',
  sql: `
      CREATE TABLE IF NOT EXISTS event_menus (
        event_id       TEXT PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
        menu           TEXT NOT NULL CHECK (json_valid(menu)),
        show_on_invite INTEGER NOT NULL DEFAULT 1 CHECK (show_on_invite IN (0, 1)),
        updated_at     TEXT NOT NULL
      );
  `,
}
