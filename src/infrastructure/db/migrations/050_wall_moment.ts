import type { Migration } from '../migrator'

/**
 * The host's moment on the wall remote (spec 40 family, brief of 11/12): « Vive les mariés », « Tournée
 * générale », « Santé ! », « Lever de rideau », « Le feu s'avive ». Three nullable columns on
 * `event_wall_remote`, written together and cleared together: the kind (a key of the catalogue in
 * `wallMoment.ts`, read tolerantly: an unknown one is "no moment"), the instant it started and the instant
 * it is over (the "until" of the featured photograph: it puts itself out, a restart changes nothing).
 * Every row that exists reads "no moment". The setting that switches moments off is in the event's
 * settings JSON, not here.
 */
export const migration050: Migration = {
  id: 50,
  name: 'wall_moment',
  sql: `
      ALTER TABLE event_wall_remote ADD COLUMN moment_kind TEXT;
      ALTER TABLE event_wall_remote ADD COLUMN moment_started_at TEXT;
      ALTER TABLE event_wall_remote ADD COLUMN moment_until TEXT;
  `,
}
