import type { Migration } from '../migrator'

/**
 * Recovery links of a reply (spec 45, G2, ADR 0030): one row per link mailed, so a second request never kills a link
 * the guest still holds. Migration 052 kept **one** digest on `guest_rsvp_contacts` (`recover_token_hash`,
 * `recover_expires_at`); those two columns stay in 052 (never edited, preprod runs main's image) and are **unused** from
 * here on. Nothing was ever written to them by a released version.
 *
 * - `token_hash`: SHA-256 of the token in the mailed `#k=` link; the token itself is never stored.
 * - the row goes with its reply and its event (`ON DELETE CASCADE`); the application also drops a reply's links when its
 *   address changes, is erased or is stopped.
 * - at most three live links per reply: the oldest is dropped when a fourth is armed (`armRecover`).
 *
 * Kept in one file so that renumbering it after another migration lands is a two-line change.
 */
export const migration053: Migration = {
  id: 53,
  name: 'guest_recover_links',
  sql: `
      CREATE TABLE IF NOT EXISTS guest_recover_links (
        token_hash TEXT PRIMARY KEY,
        rsvp_id    TEXT NOT NULL REFERENCES guest_rsvps (id) ON DELETE CASCADE,
        event_id   TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
        expires_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_guest_recover_links_rsvp
        ON guest_recover_links (rsvp_id);
      CREATE INDEX IF NOT EXISTS idx_guest_recover_links_event
        ON guest_recover_links (event_id);
  `,
}
