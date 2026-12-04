import type { Migration } from '../migrator'

/**
 * Two more languages, Dutch (`nl`) and Brazilian Portuguese (`pt`), in the three columns whose
 * `CHECK` lists the languages: `guest_invites.language`, `signup_requests.locale` and
 * `clients.locale`. SQLite cannot alter a `CHECK`, so each table gets the treatment its place in
 * the schema allows.
 *
 * - **`guest_invites` and `signup_requests` are rebuilt**, the way migration 034 rebuilt
 *   `album_books`: nothing references either table, so the old one can be renamed aside and
 *   dropped without a foreign key action firing anywhere. Each new table is the current one
 *   (008-047, columns in the same order, `CHECK`s and foreign keys written again) with the wider
 *   list; every row is copied; `signup_requests`' six indexes are dropped before the rename and
 *   recreated under their names.
 * - **`clients` is not rebuilt.** Four tables reference it (`events` with `RESTRICT`,
 *   `client_members` and `account_tokens` with `CASCADE`, `signup_requests` with `SET NULL`), and
 *   dropping the old table inside the migrator's transaction (foreign keys on, which cannot be
 *   switched off there) runs an implicit `DELETE` that fires those actions. So the language moves
 *   to a new column, `mail_locale`, which `ALTER TABLE … ADD COLUMN` can create with the wider
 *   `CHECK`, and is backfilled from `locale`. `locale` stays in place, unread and unwritten
 *   (its `DEFAULT 'fr'` fills it on insert); dropping it would need the same rebuild.
 *
 * No row is added, lost or changed: `migrator.test.ts` checks the copies and the backfill. Kept
 * in one file so renumbering it after another migration lands is a two-line change.
 */
export const migration048: Migration = {
  id: 48,
  name: 'seven_languages',
  sql: `
      ALTER TABLE guest_invites RENAME TO guest_invites_before_048;

      CREATE TABLE guest_invites (
        event_id            TEXT PRIMARY KEY REFERENCES events (id) ON DELETE CASCADE,
        token               TEXT NOT NULL UNIQUE,
        enabled             INTEGER NOT NULL DEFAULT 0,
        title               TEXT,
        starts_at           TEXT,
        ends_at             TEXT,
        time_zone           TEXT,
        venue_name          TEXT,
        address             TEXT,
        message             TEXT,
        language            TEXT NOT NULL,
        updated_at          TEXT NOT NULL,
        rsvp_enabled        INTEGER NOT NULL DEFAULT 0 CHECK (rsvp_enabled IN (0, 1)),
        rsvp_deadline       TEXT,
        rsvp_closed_at      TEXT,
        rsvp_form           TEXT CHECK (rsvp_form IS NULL OR json_valid(rsvp_form)),
        practical_info      TEXT CHECK (practical_info IS NULL OR json_valid(practical_info)),
        address_after_reply INTEGER NOT NULL DEFAULT 0 CHECK (address_after_reply IN (0, 1)),

        CHECK (enabled IN (0, 1)),
        CHECK (language IN ('fr', 'de', 'en', 'es', 'it', 'nl', 'pt'))
      );

      INSERT INTO guest_invites (event_id, token, enabled, title, starts_at, ends_at, time_zone,
                                 venue_name, address, message, language, updated_at, rsvp_enabled,
                                 rsvp_deadline, rsvp_closed_at, rsvp_form, practical_info,
                                 address_after_reply)
        SELECT event_id, token, enabled, title, starts_at, ends_at, time_zone,
               venue_name, address, message, language, updated_at, rsvp_enabled,
               rsvp_deadline, rsvp_closed_at, rsvp_form, practical_info,
               address_after_reply
          FROM guest_invites_before_048;

      DROP TABLE guest_invites_before_048;

      DROP INDEX IF EXISTS idx_signup_requests_email;
      DROP INDEX IF EXISTS idx_signup_requests_status;
      DROP INDEX IF EXISTS idx_signup_requests_decided_by;
      DROP INDEX IF EXISTS idx_signup_requests_client_id;
      DROP INDEX IF EXISTS idx_signup_requests_invitation_token_id;
      DROP INDEX IF EXISTS idx_signup_requests_one_unconfirmed;

      ALTER TABLE signup_requests RENAME TO signup_requests_before_048;

      CREATE TABLE signup_requests (
        id                  TEXT PRIMARY KEY,
        -- Normalised like users.email (the EmailAddress form).
        email               TEXT NOT NULL,
        client_name         TEXT NOT NULL CHECK (length(client_name) BETWEEN 1 AND 200),
        note                TEXT,
        -- YYYY-MM-DD
        event_date          TEXT,
        locale              TEXT NOT NULL
                            CHECK (locale IN ('fr', 'en', 'de', 'es', 'it', 'nl', 'pt')),
        status              TEXT NOT NULL
                            CHECK (status IN ('unconfirmed', 'pending', 'approving',
                                              'approved', 'refused', 'expired')),
        created_at          TEXT NOT NULL,
        confirmed_at        TEXT,
        -- When the request entered 'approving' (the claim); the sweep gives a claim older than an hour back.
        claimed_at          TEXT,
        decided_at          TEXT,
        decided_by          TEXT REFERENCES users (id) ON DELETE SET NULL,
        client_id           TEXT REFERENCES clients (id) ON DELETE SET NULL,
        invitation_token_id TEXT REFERENCES account_tokens (id) ON DELETE SET NULL,

        CHECK ((status = 'approving') = (claimed_at IS NOT NULL))
      );

      INSERT INTO signup_requests (id, email, client_name, note, event_date, locale, status,
                                   created_at, confirmed_at, claimed_at, decided_at, decided_by,
                                   client_id, invitation_token_id)
        SELECT id, email, client_name, note, event_date, locale, status,
               created_at, confirmed_at, claimed_at, decided_at, decided_by,
               client_id, invitation_token_id
          FROM signup_requests_before_048;

      DROP TABLE signup_requests_before_048;

      CREATE INDEX idx_signup_requests_email
        ON signup_requests (email, created_at);
      CREATE INDEX idx_signup_requests_status
        ON signup_requests (status, created_at);
      CREATE INDEX idx_signup_requests_decided_by
        ON signup_requests (decided_by);
      CREATE INDEX idx_signup_requests_client_id
        ON signup_requests (client_id);
      CREATE INDEX idx_signup_requests_invitation_token_id
        ON signup_requests (invitation_token_id);
      CREATE UNIQUE INDEX idx_signup_requests_one_unconfirmed
        ON signup_requests (email)
        WHERE status = 'unconfirmed';

      ALTER TABLE clients ADD COLUMN mail_locale TEXT NOT NULL DEFAULT 'fr'
        CHECK (mail_locale IN ('fr', 'en', 'de', 'es', 'it', 'nl', 'pt'));

      UPDATE clients SET mail_locale = locale;
  `,
}
