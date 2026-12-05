import type { Migration } from '../migrator'

/**
 * The hosts' feedback (spec 43, ADR 0025): what an organiser says of the product after a finished evening, with or
 * without leave to publish it, and the answers to the one question "would you give us your opinion?".
 *
 * - **`host_feedback`**: one row per feedback. `user_id` is the author (`ON DELETE SET NULL`: an account's deletion
 *   first erases or empties its rows, see `withdrawFeedback`, and what stays is the trace of a published one);
 *   `client_id` and `event_id` carry **no foreign key** on purpose, because the feedback outlives the purge of the
 *   evening and the erasure of the client: the operator's page reads their names when they still exist. `status` is
 *   the operator's (`new`, `published`, `set_aside`) or `withdrawn`, the trace of a published feedback its author took
 *   back. At most one **live** feedback per account (the partial unique index; a trace has no author). `consent_version`
 *   is the version of the consent box's text, set by the server; `consented_at` is null when the host did not agree to
 *   a publication.
 * - **`host_feedback_asks`**: the answer of an account to "later" or "never", with the evening it was about.
 * - **`host_feedback_mailed`**: the accounts the box has already written to about it, so the mail goes **once per
 *   account ever**, whatever evening it was about (the ledger of notices holds one row per event and goes with it).
 *
 * Kept in one file so that renumbering it after another migration lands is a two-line change.
 */
export const migration049: Migration = {
  id: 49,
  name: 'host_feedback',
  sql: `
      CREATE TABLE IF NOT EXISTS host_feedback (
        id                 TEXT PRIMARY KEY,
        user_id            TEXT REFERENCES users (id) ON DELETE SET NULL,
        client_id          TEXT NOT NULL,
        event_id           TEXT NOT NULL,
        event_photo_count  INTEGER NOT NULL CHECK (event_photo_count >= 0),
        rating             INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
        text               TEXT NOT NULL CHECK (length(text) <= 8000),
        locale             TEXT NOT NULL,
        publish            INTEGER NOT NULL CHECK (publish IN (0, 1)),
        signature_name     TEXT,
        occasion           TEXT,
        status             TEXT NOT NULL CHECK (status IN ('new', 'published', 'set_aside', 'withdrawn')),
        consent_version    INTEGER NOT NULL,
        consented_at       TEXT,
        created_at         TEXT NOT NULL,
        updated_at         TEXT NOT NULL
      );

      CREATE UNIQUE INDEX IF NOT EXISTS idx_host_feedback_user
        ON host_feedback (user_id) WHERE user_id IS NOT NULL;
      CREATE INDEX IF NOT EXISTS idx_host_feedback_created ON host_feedback (created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_host_feedback_client ON host_feedback (client_id);

      CREATE TABLE IF NOT EXISTS host_feedback_asks (
        user_id     TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
        choice      TEXT NOT NULL CHECK (choice IN ('later', 'never')),
        event_id    TEXT NOT NULL,
        decided_at  TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS host_feedback_mailed (
        user_id    TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
        mailed_at  TEXT NOT NULL
      );
  `,
}
