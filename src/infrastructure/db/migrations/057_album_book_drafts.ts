import type { Migration } from '../migrator'

/**
 * The photo-book editor's storage (spec 47, section 5).
 *
 * - **`album_book_drafts`**: the host's draft of the book, one row per event, kept apart from `album_books`
 *   (a `done` PDF stays downloadable while the host edits). Ids and the host's own words only: no guest text is ever
 *   copied here. `revision` is the optimistic-concurrency counter, `page_seq` the next page id (ids are never reused)
 *   and `notices_json` the points of the proof the book itself raised. The primary key leads with `event_id`, so the
 *   cascade of a deleted event finds the row by it.
 * - **`album_books` gains four columns by `ADD COLUMN`**, without a rebuild (no existing `CHECK` is touched, the new
 *   columns have none that could break a row): `version` (books finished for the event), `from_draft_revision`
 *   (`NULL` for an automatic book) and `validated_plan_json` / `validated_edits_json`, the only copy of a validated
 *   book. Every existing row reads as an automatic book of version 0.
 *
 * Forward-only, like every migration: an older build refuses a database that has it applied.
 * Kept in one file so renumbering it after another migration lands is a two-line change.
 */
export const migration057: Migration = {
  id: 57,
  name: 'album_book_drafts',
  sql: `
      CREATE TABLE IF NOT EXISTS album_book_drafts (
        event_id     TEXT    PRIMARY KEY REFERENCES events (id) ON DELETE CASCADE,
        revision     INTEGER NOT NULL CHECK (revision >= 0),
        page_seq     INTEGER NOT NULL CHECK (page_seq >= 0),
        options_json TEXT    NOT NULL CHECK (json_valid(options_json)),
        plan_json    TEXT    NOT NULL CHECK (json_valid(plan_json)),
        edits_json   TEXT    NOT NULL CHECK (json_valid(edits_json)),
        acks_json    TEXT    NOT NULL CHECK (json_valid(acks_json)),
        notices_json TEXT    NOT NULL CHECK (json_valid(notices_json)),
        composed_at  TEXT,
        created_at   TEXT    NOT NULL,
        updated_at   TEXT    NOT NULL
      );

      ALTER TABLE album_books ADD COLUMN version INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE album_books ADD COLUMN from_draft_revision INTEGER;
      ALTER TABLE album_books ADD COLUMN validated_plan_json TEXT;
      ALTER TABLE album_books ADD COLUMN validated_edits_json TEXT;
  `,
}
