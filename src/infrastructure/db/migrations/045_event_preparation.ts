import type { Migration } from '../migrator'

/**
 * The preparation checklist and "Tester mon événement" (spec 38, ADR 0022).
 *
 * - **`event_preparation`**: one row per event, created on the first write. Every line of the
 *   checklist that is ticked from a fact the server saw keeps that fact's date here. The test
 *   session (a hashed token, its expiry and the photo it produced) lives in the same row, and
 *   `test_wall_served_at` is a dated fact that survives the test's erasure.
 * - **`photos.is_test` and `guests.is_test`**: the rehearsal's photograph and guest. Every reader of
 *   either table filters `is_test = 0` unless it is on the closed list of `testPhotos.guard.test.ts`.
 * - **The unique index on `(event_id, content_hash)` becomes partial** (`is_test = 0`): a rehearsal
 *   photograph taken from a file a real guest also sent must not collide with it, and a real guest
 *   must never be told their photograph is a "duplicate" of a test that is about to be erased. A plain
 *   index keeps the lookups by digest (the file reference count) on an index.
 */
export const migration045: Migration = {
  id: 45,
  name: 'event_preparation',
  sql: `
      CREATE TABLE IF NOT EXISTS event_preparation (
        event_id            TEXT PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
        appearance_ack_at   TEXT,
        moderation_ack_at   TEXT,
        print_opened_at     TEXT,
        wall_seen_at        TEXT,
        dismissed_at        TEXT,
        test_token_hash     TEXT,
        test_expires_at     TEXT,
        test_photo_id       TEXT,
        test_wall_served_at TEXT
      );

      ALTER TABLE photos ADD COLUMN is_test INTEGER NOT NULL DEFAULT 0 CHECK (is_test IN (0, 1));
      ALTER TABLE guests ADD COLUMN is_test INTEGER NOT NULL DEFAULT 0 CHECK (is_test IN (0, 1));
      CREATE INDEX IF NOT EXISTS idx_photos_test ON photos (event_id) WHERE is_test = 1;
      -- At most one rehearsal guest per event: two phones racing on one key cannot both join.
      CREATE UNIQUE INDEX IF NOT EXISTS idx_guests_test ON guests (event_id) WHERE is_test = 1;

      DROP INDEX IF EXISTS idx_photos_event_hash;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_photos_event_hash
        ON photos (event_id, content_hash) WHERE is_test = 0;
      CREATE INDEX IF NOT EXISTS idx_photos_event_hash_any ON photos (event_id, content_hash);
  `,
}
