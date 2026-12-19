import type { AlbumBook } from '../../../domain/book/albumBook'
import type { BookStaleReason } from '../../../domain/book/albumBookStatus'
import type { EventId } from '../../../domain/shared/ids'
import type { AlbumBookRepository } from '../../ports/albumBookRepository'

/** A guest's removal voids a book: it is not the host's request that went wrong, so it is not charged (spec 47). */
const REMOVALS: readonly BookStaleReason[] = ['photoRemoved', 'messageRemoved', 'captionChanged']

/** Does the previous book of the event give its request back? `failed`, or `stale` because something was removed. */
export const refundsRequest = (previous: AlbumBook | null, since: Date): boolean =>
  previous !== null &&
  previous.requestedAt.getTime() >= since.getTime() &&
  (previous.status === 'failed' ||
    (previous.status === 'stale' &&
      previous.staleReason !== null &&
      REMOVALS.includes(previous.staleReason)))

/** The requests of the window that count against the daily ceiling, and the earliest of them. */
export const countedRequests = async (
  books: Pick<AlbumBookRepository, 'countRequestsSince' | 'firstRequestSince'>,
  eventId: EventId,
  since: Date,
  previous: AlbumBook | null,
): Promise<{ readonly counted: number; readonly oldest: Date | null }> => {
  const requested = await books.countRequestsSince(eventId, since)
  const counted = Math.max(0, requested - (refundsRequest(previous, since) ? 1 : 0))
  const oldest = counted === 0 ? null : await books.firstRequestSince(eventId, since)
  return { counted, oldest }
}
