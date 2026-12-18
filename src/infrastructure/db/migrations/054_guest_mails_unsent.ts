import type { Migration } from '../migrator'

/**
 * The count of mails to guests that **could not leave in time** (spec 45, section 5: "N mails aux invités n'ont pas pu
 * partir"): a mail the day's budget or a ceiling held back until it stopped being worth sending. One counter per
 * invitation, a number and nothing else (no address, no reply), shown to the host on the Réponses page.
 *
 * Kept in one file so that renumbering it after another migration lands is a two-line change.
 */
export const migration054: Migration = {
  id: 54,
  name: 'guest_mails_unsent',
  sql: `
      ALTER TABLE guest_invites ADD COLUMN unsent_guest_mails INTEGER NOT NULL DEFAULT 0
        CHECK (unsent_guest_mails >= 0);
  `,
}
