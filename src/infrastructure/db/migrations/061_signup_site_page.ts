import type { Migration } from '../migrator'

/**
 * Which page of the showcase site a signup started from (Pierre 21/12, "signups per site page").
 *
 * 1. `signup_requests.site_page`: nullable, a page key (`siteSignupPage.ts`: lowercase words joined by dashes,
 *    at most 80 characters). Every row that exists reads `NULL`. It is erased with the request, as today.
 *    A rebuild of `signup_requests` must copy it.
 * 2. `signup_site_page_counts`: the same anonymous counter as `signup_origin_counts` (055), per UTC day and page.
 *    `requested` when a request is created, `opened` when its account opens, in the write's own transaction, and
 *    kept whatever happens to the requests. The page is not a closed list (the site grows), which is fine: it
 *    comes from a public marketing page, never from an event or a guest, and the rows are bounded by the signup
 *    rate limits. The counters start at zero on deploy.
 */
export const migration061: Migration = {
  id: 61,
  name: 'signup_site_page',
  sql: `
      ALTER TABLE signup_requests ADD COLUMN site_page TEXT
        CHECK (site_page IS NULL OR length(site_page) <= 80);

      CREATE TABLE IF NOT EXISTS signup_site_page_counts (
        day       TEXT NOT NULL
                  CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
        page      TEXT NOT NULL CHECK (length(page) BETWEEN 1 AND 80),
        requested INTEGER NOT NULL DEFAULT 0 CHECK (requested >= 0),
        opened    INTEGER NOT NULL DEFAULT 0 CHECK (opened >= 0),
        PRIMARY KEY (day, page)
      ) WITHOUT ROWID;
  `,
}
