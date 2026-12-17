import type { Migration } from '../migrator'

/**
 * Where a signup came from (the "Create your wall" line, 17/12, ADR 0018 amendment).
 *
 * 1. `signup_requests.origin`: nullable, one of the three kinds of page that carry the line. Every row that
 *    exists reads `NULL` ("direct"). A rebuild of `signup_requests` (as 048 did for seven languages) must copy it.
 * 2. `signup_origin_counts`: a tiny, content-free counter per UTC day and origin. The requests are erased after
 *    at most 60 days (`signupRetention.ts`), so an "all time" figure cannot be read from them: it is counted
 *    on the way in (`requested`, when a request is created) and on the way to an account (`opened`, when
 *    it is finalised), in the same transaction as the write. A row holds no address, no id, no client and no
 *    event, so there is nothing to erase for `eraseClient` or the sweep, and it is kept. The counters start at
 *    zero on deploy: the rows that exist carry no origin to backfill from.
 */
export const migration051: Migration = {
  id: 51,
  name: 'signup_origin',
  sql: `
      ALTER TABLE signup_requests ADD COLUMN origin TEXT
        CHECK (origin IS NULL OR origin IN ('gallery', 'invitation', 'feed'));

      CREATE TABLE IF NOT EXISTS signup_origin_counts (
        day       TEXT NOT NULL
                  CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
        origin    TEXT NOT NULL CHECK (origin IN ('gallery', 'invitation', 'feed', 'direct')),
        requested INTEGER NOT NULL DEFAULT 0 CHECK (requested >= 0),
        opened    INTEGER NOT NULL DEFAULT 0 CHECK (opened >= 0),
        PRIMARY KEY (day, origin)
      ) WITHOUT ROWID;
  `,
}
