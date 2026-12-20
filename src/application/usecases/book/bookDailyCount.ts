import type { EventId } from '../../../domain/shared/ids'
import type { AlbumBookRepository } from '../../ports/albumBookRepository'

/**
 * The requests of the window that count against the daily ceiling, and the earliest of them. A request that a failure or a
 * removal made void is already marked as given back in the ledger (`albumBook.refundsRequest`, written by the repository),
 * so it stays out even after the book was redone.
 */
export const countedRequests = async (
  books: Pick<AlbumBookRepository, 'countRequestsSince' | 'firstRequestSince'>,
  eventId: EventId,
  since: Date,
): Promise<{ readonly counted: number; readonly oldest: Date | null }> => {
  const counted = await books.countRequestsSince(eventId, since)
  const oldest = counted === 0 ? null : await books.firstRequestSince(eventId, since)
  return { counted, oldest }
}
