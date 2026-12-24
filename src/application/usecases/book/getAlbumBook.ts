import { heldUntil, type AlbumBook } from '../../../domain/book/albumBook'
import { hasFile } from '../../../domain/book/albumBookStatus'
import { MAX_ENTRIES_PER_EVENT } from '../../../domain/guestbook/guestbookLimits'
import { DomainError } from '../../../domain/shared/errors'
import type { EventId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { AlbumBookRepository } from '../../ports/albumBookRepository'
import type { AlbumBookDraftRepository } from '../../ports/albumBookDraftRepository'
import type { BookFileStore } from '../../ports/bookFileStore'
import type { EventRepository } from '../../ports/eventRepository'
import type { GuestbookRepository } from '../../ports/guestbookRepository'
import type { PhotoRepository } from '../../ports/photoRepository'
import type { Clock } from '../../ports/clock'
import { bookWindowStart } from '../../../domain/book/bookCaps'
import { countedRequests } from './bookDailyCount'
import { requireReadable } from '../shared/eventRole'

/**
 * The state of the event's book for the host's screen: the row, or `null` when none was ever
 * requested, and what the form needs to offer its choices: the published photographs (clips left
 * out) and the published written messages of the album **now**, which are not what a book will
 * hold (a book is frozen at its own request). Reads and writes nothing; a suspended client is
 * told so, like every read of its event.
 */

export interface AlbumCounts {
  readonly photos: number
  readonly messages: number
}

export interface GetAlbumBookDeps {
  readonly events: EventRepository
  readonly books: Pick<AlbumBookRepository, 'find' | 'countRequestsSince' | 'firstRequestSince'>
  readonly photos: Pick<PhotoRepository, 'countPublishedPhotos' | 'countPublishedPhotosSince'>
  readonly guestbook: Pick<GuestbookRepository, 'listWrittenByStatuses'>
  readonly bookFiles: Pick<BookFileStore, 'stat'>
  /** The host's draft (spec 47): only its existence and revision are read here. */
  readonly drafts: Pick<AlbumBookDraftRepository, 'summary'>
  /** `BOOK_MAX_PHOTOS`: "every photograph" is refused above it, which the form must say. */
  readonly maxPhotos: number
  /** `BOOK_MAX_MESSAGES`: the most guest-book messages one book prints. */
  readonly maxMessages: number
  /** `BOOK_PRINT_ENABLED`: whether the form offers the printer version. */
  readonly printEnabled: boolean
  /** `BOOK_MAX_PER_EVENT_PER_DAY`: the ceiling `requestsLeftToday` is counted against. */
  readonly maxPerEventPerDay: number
  readonly clock: Clock
}

/** What the box lets a book be, so the form offers only that. */
export interface BookOffer {
  readonly maxPhotos: number
  readonly maxMessages: number
  readonly printVersion: boolean
}

export interface AlbumBookState {
  readonly book: AlbumBook | null
  readonly counts: AlbumCounts
  /** Photographs published after the finished book was frozen (spec 53, P4), `0` for any other state. */
  readonly publishedSince: number
  /** Written messages the finished book would print today and does not have, `0` for any other state. */
  readonly messagesSince: number
  readonly offer: BookOffer
  /** The sizes of the two printer files of a finished book that has them, else `null`. */
  readonly printFiles: { readonly interior: number; readonly cover: number } | null
  /** Books the host may still ask for in the rolling day (spec 47): a request a removal or a failure voided is not counted. */
  readonly requestsLeftToday: number
  /** The host's draft of the book (spec 47), or `null`: the page offers to go on editing it, or to start one. */
  readonly draft: { readonly revision: number; readonly updatedAt: Date } | null
}

export type GetAlbumBook = (input: {
  readonly eventId: EventId
}) => Promise<Result<AlbumBookState, DomainError>>

export const makeGetAlbumBook =
  ({
    events,
    books,
    photos,
    guestbook,
    bookFiles,
    drafts,
    maxPhotos,
    maxMessages,
    printEnabled,
    maxPerEventPerDay,
    clock,
  }: GetAlbumBookDeps): GetAlbumBook =>
  async ({ eventId }) => {
    const event = await events.findById(eventId)
    if (event === null) return err(DomainError.notFound('event.notFound'))
    const readable = requireReadable(event)
    if (!readable.ok) return readable

    const published = await photos.countPublishedPhotos(eventId)

    const messages = await guestbook.listWrittenByStatuses(
      eventId,
      ['published'],
      MAX_ENTRIES_PER_EVENT,
    )
    const book = await books.find(eventId)
    let printFiles: AlbumBookState['printFiles'] = null
    if (book !== null && hasFile(book.status) && book.printByteSize !== null) {
      const interior = await bookFiles.stat(eventId, 'printInterior')
      const cover = await bookFiles.stat(eventId, 'printCover')
      if (interior !== null && cover !== null)
        printFiles = { interior: interior.size, cover: cover.size }
    }
    const since = book === null ? null : heldUntil(book)
    const publishedSince =
      book !== null && since !== null && hasFile(book.status)
        ? await photos.countPublishedPhotosSince(eventId, since)
        : 0
    // A message approved after the book was made was waiting then: it counts as one sent after it.
    let messagesSince = 0
    if (book !== null && since !== null && hasFile(book.status) && book.options.includeGuestbook) {
      const joined = messages.filter(
        (entry) =>
          entry.createdAt > since.sent ||
          (entry.review !== null && entry.review.at > since.approved),
      ).length
      // A book that was already full would print none of them.
      messagesSince = Math.min(joined, Math.max(0, maxMessages - (messages.length - joined)))
    }
    const { counted } = await countedRequests(books, eventId, bookWindowStart(clock.now()))
    return ok({
      book,
      counts: { photos: published, messages: messages.length },
      publishedSince,
      messagesSince,
      offer: { maxPhotos, maxMessages, printVersion: printEnabled },
      printFiles,
      requestsLeftToday: Math.max(0, maxPerEventPerDay - counted),
      draft: await drafts.summary(eventId),
    })
  }
