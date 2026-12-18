import type { Migration } from '../migrator'

/**
 * The third event role, `cohost`, in the two columns whose `CHECK` lists the roles.
 * SQLite cannot alter a `CHECK`, so each table gets the treatment its place in the schema allows
 * (the same split migration 048 took for the languages).
 *
 * - **`event_memberships` is rebuilt**, the way 034 and 048 rebuilt their tables: nothing references
 *   it, so the old one can be renamed aside and dropped without a foreign key action firing anywhere.
 *   The new table is the current one (001, with `rsvp_seen_at` from 036 and `rsvp_digest` and
 *   `rsvp_digest_at` from 042, columns in the same order, `CHECK`s and the two cascading foreign
 *   keys written again) with `cohost` in the role list; every row is copied, and its one index
 *   (`idx_memberships_user`) is dropped before the rename and recreated under its name.
 * - **`account_tokens` is not rebuilt.** `signup_requests.invitation_token_id` references it with
 *   `ON DELETE SET NULL`, and dropping the old table inside the migrator's transaction (foreign keys
 *   on, which cannot be switched off there) runs an implicit `DELETE` that fires that action and
 *   would null every signup's link to its invitation. So the role an invitation grants moves to a new
 *   column, `granted_event_role`, which `ALTER TABLE … ADD COLUMN` can create with the wider `CHECK`,
 *   and is backfilled from `event_role`. `event_role` stays in place with its old `CHECK`: a co-host
 *   invitation writes `moderator` there and `cohost` in the new column, and every reader takes
 *   `COALESCE(granted_event_role, event_role)`. **That fails closed**: a reader that forgets the new
 *   column grants a moderator, never a co-host.
 *
 * No row is added, lost or changed: `migrator.test.ts` checks the copies and the backfill. The
 * migration is forward-only, like every one: an older build refuses a database that has it applied.
 * Kept in one file so renumbering it after another migration lands is a two-line change.
 */
export const migration052: Migration = {
  id: 52,
  name: 'co_host_role',
  sql: `
      DROP INDEX IF EXISTS idx_memberships_user;

      ALTER TABLE event_memberships RENAME TO event_memberships_before_052;

      CREATE TABLE event_memberships (
        event_id       TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
        user_id        TEXT NOT NULL REFERENCES users (id)  ON DELETE CASCADE,
        role           TEXT NOT NULL CHECK (role IN ('owner', 'cohost', 'moderator')),
        granted_at     TEXT NOT NULL,
        rsvp_seen_at   TEXT,
        rsvp_digest    INTEGER NOT NULL DEFAULT 0 CHECK (rsvp_digest IN (0, 1)),
        rsvp_digest_at TEXT,
        PRIMARY KEY (event_id, user_id)
      );

      INSERT INTO event_memberships (event_id, user_id, role, granted_at, rsvp_seen_at,
                                     rsvp_digest, rsvp_digest_at)
        SELECT event_id, user_id, role, granted_at, rsvp_seen_at, rsvp_digest, rsvp_digest_at
          FROM event_memberships_before_052;

      DROP TABLE event_memberships_before_052;

      -- The dashboard lists a user's events; the PK covers the authorization lookup.
      CREATE INDEX idx_memberships_user ON event_memberships (user_id, event_id);

      ALTER TABLE account_tokens ADD COLUMN granted_event_role TEXT
        CHECK (granted_event_role IS NULL OR granted_event_role IN ('moderator', 'cohost'));

      UPDATE account_tokens SET granted_event_role = event_role WHERE event_role IS NOT NULL;
  `,
}
