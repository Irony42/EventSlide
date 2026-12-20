import type { Migration } from '../migrator'

/**
 * A request a book made void is given back for good (spec 47, "Plafond quotidien").
 *
 * `album_book_requests` is the ledger of the three-books-a-day ceiling. A book that failed, or that a removal made `stale`
 * (`photoRemoved`, `messageRemoved`, `captionChanged`), was not the host's doing: its request gets `refunded = 1` and no
 * longer counts. Until now the refund was read off the event's *previous* book row, so it vanished as soon as the book was
 * redone (the redone one replaces that row): validating three times with one removal in between left no request.
 *
 * The backfill refunds the request of every book that is `failed` or `stale` by a removal today (the one request whose
 * `requested_at` is the book's), so the number a host sees does not change on upgrade. Forward-only: an older build
 * refuses a database that has it applied.
 */
export const migration058: Migration = {
  id: 58,
  name: 'album_book_request_refund',
  sql: `
      ALTER TABLE album_book_requests
        ADD COLUMN refunded INTEGER NOT NULL DEFAULT 0 CHECK (refunded IN (0, 1));

      UPDATE album_book_requests SET refunded = 1
       WHERE EXISTS (
         SELECT 1 FROM album_books b
          WHERE b.event_id = album_book_requests.event_id
            AND b.requested_at = album_book_requests.requested_at
            AND (b.status = 'failed'
                 OR (b.status = 'stale'
                     AND b.stale_reason IN ('photoRemoved', 'messageRemoved', 'captionChanged')))
       );
    `,
}
