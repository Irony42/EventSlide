import type { Migration } from '../migrator'

/**
 * Mails to the guests who ask for them (spec 45, ADR 0030): an optional address per reply, the ledger of what was
 * mailed, the counters that keep a public form from being used to write to strangers, and the invitation's own state
 * (the switch, the tracked details, the cancellation).
 *
 * - **`guest_rsvp_contacts`**: one row per reply that gave an address, **in clear** (the box has to write to it), with the
 *   `stop_token` that goes in every mail (in clear: it can only erase this address) and the recovery link's digest and
 *   expiry (G2). It goes **with its reply** (`ON DELETE CASCADE`): erasing, expiry, purge and the client's erasure reach
 *   it. The day's count of address changes lives in **`guest_address_changes`**, not on this row: erasing the address
 *   and giving one again must not start the count over. The host never reads it: no DTO, no export, no audit carries an address.
 * - **`guest_mail_notices`**: one row per `(reply, kind, key)`, **noted before the mail is handed to the relay** (a crash in
 *   between loses a mail and never sends two). `sent_at` is when the row was settled and `outcome` how: `sent` only when the relay accepted the mail, `skipped` for
 *   everything else (stale, reply gone, refused, expired); only `sent` counts as a mail. `due_until` is for the kinds that wait in a queue (G3, G8, G8b): the sweep
 *   replays a row with no `sent_at` until then. **No `CHECK` on `kind`**: the vocabulary is the domain's
 *   (`GUEST_MAIL_KINDS`), as for `event_mail_notices`.
 * - **`guest_mail_throttle`**: counters by address digest or by event and day. **They depend on no reply**: erasing a reply
 *   and giving it again must not reset them. The digest is SHA-256 of the normalised address without a salt (so one mailbox
 *   is one count across the box); the table holds no address and is erased after two days.
 * - **`guest_invites`**: `guest_mails` (the host's switch, on by default), `mailed_details` (the day, hour, venue and address
 *   last mailed, JSON), `details_changed_at`, `change_mails_sent`, `last_change_mail_at`, `cancelled_at`. `mailed_details`
 *   stays NULL for the invitations that exist: an invitation's hour is read in an IANA zone, which SQL cannot do, so the first
 *   save after the upgrade seeds it from the invitation as it was (no false change is ever mailed).
 * - **`mail_daily_counts.guest_count`**: the day's mails to guests, held under a second ceiling
 *   (`GUEST_MAIL_MAX_PER_DAY`) so the hosts' mails keep their place.
 *
 * Kept in one file so that renumbering it after another migration lands is a two-line change.
 */
export const migration052: Migration = {
  id: 52,
  name: 'guest_mails',
  sql: `
      CREATE TABLE IF NOT EXISTS guest_rsvp_contacts (
        rsvp_id             TEXT PRIMARY KEY REFERENCES guest_rsvps (id) ON DELETE CASCADE,
        event_id            TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
        email               TEXT NOT NULL,
        stop_token          TEXT NOT NULL UNIQUE,
        recover_token_hash  TEXT UNIQUE,
        recover_expires_at  TEXT,
        created_at          TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_guest_rsvp_contacts_event
        ON guest_rsvp_contacts (event_id, email);

      CREATE TABLE IF NOT EXISTS guest_address_changes (
        rsvp_id  TEXT PRIMARY KEY REFERENCES guest_rsvps (id) ON DELETE CASCADE,
        day      TEXT NOT NULL,
        changes  INTEGER NOT NULL CHECK (changes >= 0)
      );

      CREATE TABLE IF NOT EXISTS guest_mail_notices (
        rsvp_id   TEXT NOT NULL REFERENCES guest_rsvps (id) ON DELETE CASCADE,
        event_id  TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
        kind      TEXT NOT NULL,
        key       TEXT NOT NULL,
        due_until TEXT,
        sent_at   TEXT,
        outcome   TEXT CHECK (outcome IN ('sent', 'skipped')),
        PRIMARY KEY (rsvp_id, kind, key)
      );
      CREATE INDEX IF NOT EXISTS idx_guest_mail_notices_event
        ON guest_mail_notices (event_id, sent_at);
      CREATE INDEX IF NOT EXISTS idx_guest_mail_notices_due
        ON guest_mail_notices (due_until) WHERE sent_at IS NULL;

      CREATE TABLE IF NOT EXISTS guest_mail_throttle (
        scope TEXT NOT NULL,
        kind  TEXT NOT NULL,
        day   TEXT NOT NULL,
        count INTEGER NOT NULL CHECK (count >= 0),
        PRIMARY KEY (scope, kind, day)
      );

      ALTER TABLE guest_invites ADD COLUMN guest_mails INTEGER NOT NULL DEFAULT 1
        CHECK (guest_mails IN (0, 1));
      ALTER TABLE guest_invites ADD COLUMN mailed_details TEXT
        CHECK (mailed_details IS NULL OR json_valid(mailed_details));
      ALTER TABLE guest_invites ADD COLUMN details_changed_at TEXT;
      ALTER TABLE guest_invites ADD COLUMN change_mails_sent INTEGER NOT NULL DEFAULT 0
        CHECK (change_mails_sent >= 0);
      ALTER TABLE guest_invites ADD COLUMN last_change_mail_at TEXT;
      ALTER TABLE guest_invites ADD COLUMN cancelled_at TEXT;

      ALTER TABLE mail_daily_counts ADD COLUMN guest_count INTEGER NOT NULL DEFAULT 0
        CHECK (guest_count >= 0);
  `,
}
