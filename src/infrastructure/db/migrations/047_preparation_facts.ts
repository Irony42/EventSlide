import type { Migration } from '../migrator'

/**
 * The preparation list as facts (spec 41, ADR 0022 amended): the one new thing the server keeps is
 * the host's named agreement "Pas d'invitation", a date like the other agreements. It can be taken
 * back, so the column goes back to `NULL`. Every other new line (the date, the invitation, the
 * replies) is read from what the event already holds.
 */
export const migration047: Migration = {
  id: 47,
  name: 'preparation_facts',
  sql: `
      ALTER TABLE event_preparation ADD COLUMN invitations_declined_at TEXT;
  `,
}
