import type { Migration } from '../migrator'

/**
 * A mission changed under a book (spec 49, D3): `stale_reason` gains `missionChanged`.
 *
 * `album_books` is **rebuilt**, because SQLite cannot alter a `CHECK` list (as migration 034 did for `messageRemoved`): the
 * new table is created beside the old one, every row is copied, the old one is dropped and the two indexes are recreated
 * under their names. Columns are those of 034 plus the four of 057 (`version`, `from_draft_revision`,
 * `validated_plan_json`, `validated_edits_json`). Nothing references `album_books`, so the drop cascades to nothing.
 *
 * `missionChanged` is not a removal (the host's own doing: a prompt reworded or a mission deleted), so migration 058's
 * refund list is unchanged. Forward-only: an older build refuses a database that has it applied.
 */
export const migration059: Migration = {
  id: 59,
  name: 'album_book_mission_changed',
  sql: `
      DROP INDEX IF EXISTS idx_album_books_status;
      DROP INDEX IF EXISTS idx_album_books_expires;

      ALTER TABLE album_books RENAME TO album_books_before_059;

      CREATE TABLE album_books (
        event_id        TEXT    PRIMARY KEY REFERENCES events (id) ON DELETE CASCADE,
        status          TEXT    NOT NULL
                        CHECK (status IN ('queued', 'running', 'done', 'failed', 'stale')),
        options_json    TEXT    NOT NULL,
        requested_at    TEXT    NOT NULL,
        snapshot_at     TEXT    NOT NULL,
        invalidated_at  TEXT,
        started_at      TEXT,
        done_at         TEXT,
        photo_count     INTEGER CHECK (photo_count IS NULL OR photo_count >= 0),
        skipped_count   INTEGER CHECK (skipped_count IS NULL OR skipped_count >= 0),
        page_count      INTEGER CHECK (page_count IS NULL OR page_count >= 0),
        byte_size       INTEGER CHECK (byte_size IS NULL OR byte_size >= 0),
        expires_at      TEXT,
        failure_code    TEXT    CHECK (failure_code IS NULL
                                       OR failure_code IN ('unavailable', 'tooLarge', 'empty', 'unexpected')),
        stale_reason    TEXT    CHECK (stale_reason IS NULL
                                       OR stale_reason IN ('photoRemoved', 'captionChanged',
                                                           'messageRemoved', 'fileMissing',
                                                           'missionChanged')),
        plan_json       TEXT    CHECK (plan_json IS NULL OR json_valid(plan_json)),
        selected_count  INTEGER CHECK (selected_count IS NULL OR selected_count >= 0),
        print_byte_size INTEGER CHECK (print_byte_size IS NULL OR print_byte_size >= 0),
        print_skipped   TEXT    CHECK (print_skipped IS NULL
                                       OR print_skipped IN ('tooManyPages', 'tooLarge')),
        version               INTEGER NOT NULL DEFAULT 0,
        from_draft_revision   INTEGER,
        validated_plan_json   TEXT,
        validated_edits_json  TEXT
      );

      INSERT INTO album_books (event_id, status, options_json, requested_at, snapshot_at,
                               invalidated_at, started_at, done_at, photo_count, skipped_count,
                               page_count, byte_size, expires_at, failure_code, stale_reason,
                               plan_json, selected_count, print_byte_size, print_skipped,
                               version, from_draft_revision, validated_plan_json,
                               validated_edits_json)
        SELECT event_id, status, options_json, requested_at, snapshot_at,
               invalidated_at, started_at, done_at, photo_count, skipped_count,
               page_count, byte_size, expires_at, failure_code, stale_reason,
               plan_json, selected_count, print_byte_size, print_skipped,
               version, from_draft_revision, validated_plan_json,
               validated_edits_json
          FROM album_books_before_059;

      DROP TABLE album_books_before_059;

      CREATE INDEX idx_album_books_status  ON album_books (status, requested_at);
      CREATE INDEX idx_album_books_expires ON album_books (expires_at)
        WHERE expires_at IS NOT NULL;
    `,
}
