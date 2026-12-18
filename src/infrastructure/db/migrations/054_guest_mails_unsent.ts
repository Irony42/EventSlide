import type { Migration } from '../migrator'

/**
 * The count of mails to guests that **could not leave in time** (spec 45, section 5: "N mails aux invités n'ont pas pu
 * partir"): a mail the day's budget or a ceiling held back until it stopped being worth sending. One counter per
 * invitation, a number and nothing else (no address, no reply), shown to the host on the Réponses page.
 *
 * It also holds the **round of change mails in progress** (`change_round_at`, G4): the instant that keys a round's ledger
 * rows, set when its first mail leaves (and counted then, once), cleared when the round is settled.
 *
 * Finally `guest_rsvps.guest_updated_at`: the last time **the guest** wrote the reply (create, change by their link, household
 * answer), never a host's edit or a promotion, which G4 reads to leave out a guest who replied after the change. Existing
 * replies are backfilled from `updated_at` (a reply typed by the host stays `NULL`: it reads as its creation).
 *
 * And the partial index on `guest_invites.starts_at` that the eve's candidates read (G5, every sweep: the parties that start in
 * the next two days).
 *
 * Kept in one file so that renumbering it after another migration lands is a two-line change.
 */
export const migration054: Migration = {
  id: 54,
  name: 'guest_mails_unsent',
  sql: `
      ALTER TABLE guest_invites ADD COLUMN unsent_guest_mails INTEGER NOT NULL DEFAULT 0
        CHECK (unsent_guest_mails >= 0);
      ALTER TABLE guest_invites ADD COLUMN change_round_at TEXT;
      ALTER TABLE guest_rsvps ADD COLUMN guest_updated_at TEXT;
      UPDATE guest_rsvps SET guest_updated_at = updated_at WHERE source <> 'host';
      CREATE INDEX idx_guest_invites_starts_at ON guest_invites (starts_at) WHERE starts_at IS NOT NULL;
  `,
}
