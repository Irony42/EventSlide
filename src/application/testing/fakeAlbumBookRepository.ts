import type { AlbumBookRepository } from '../ports/albumBookRepository'
import {
  finishOf,
  invalidateBook,
  recordPlan,
  refundsRequest,
  settleBook,
  startBook,
  type AlbumBook,
  type BookFinish,
  type BookVerdict,
} from '../../domain/book/albumBook'
import type { BookPlan } from '../../domain/book/bookPlan'
import { hasFile, isActive, type BookStaleReason } from '../../domain/book/albumBookStatus'
import type { EventId } from '../../domain/shared/ids'

/**
 * In-memory `AlbumBookRepository`. One row per event, a list of request instants, and the
 * same domain moves as the SQLite adapter, which the contract suite checks.
 */
export class FakeAlbumBookRepository implements AlbumBookRepository {
  private readonly books = new Map<EventId, AlbumBook>()
  private readonly requests: { readonly eventId: EventId; readonly at: Date; refunded: boolean }[] =
    []

  /** The durable refund of the SQL adapter: a failed or removal-voided book gives its own request back. */
  private refund(book: AlbumBook): void {
    if (!refundsRequest(book)) return
    for (const request of this.requests) {
      if (request.eventId === book.eventId && request.at.getTime() === book.requestedAt.getTime()) {
        request.refunded = true
      }
    }
  }

  private set(book: AlbumBook): void {
    this.books.set(book.eventId, book)
    this.refund(book)
  }

  async find(eventId: EventId): Promise<AlbumBook | null> {
    return this.books.get(eventId) ?? null
  }

  async saveRequest(book: AlbumBook): Promise<void> {
    // A new request keeps the count of books this event finished (the SQL upsert leaves `version` alone).
    this.books.set(book.eventId, { ...book, version: this.books.get(book.eventId)?.version ?? 0 })
    this.requests.push({ eventId: book.eventId, at: book.requestedAt, refunded: false })
  }

  async save(book: AlbumBook): Promise<void> {
    if (!this.books.has(book.eventId)) {
      throw new Error('AlbumBookRepository.save: no book was requested for this event')
    }
    this.set(book)
  }

  async finish(eventId: EventId, verdict: BookVerdict, now: Date): Promise<BookFinish> {
    const book = this.books.get(eventId)
    if (book === undefined) return 'superseded'
    const settled = settleBook(book, verdict, now)
    if (!settled.ok) return 'superseded'
    this.set(settled.value)
    return finishOf(settled.value)
  }

  async recordPlan(eventId: EventId, plan: BookPlan): Promise<boolean> {
    const book = this.books.get(eventId)
    if (book === undefined) return false
    const recorded = recordPlan(book, plan)
    if (!recorded.ok) return false
    this.books.set(eventId, recorded.value)
    return true
  }

  async findNextQueued(): Promise<AlbumBook | null> {
    return (
      [...this.books.values()]
        .filter((book) => book.status === 'queued')
        .sort((left, right) => left.requestedAt.getTime() - right.requestedAt.getTime())[0] ?? null
    )
  }

  async claimNext(now: Date): Promise<AlbumBook | null> {
    const next = await this.findNextQueued()
    if (next === null) return null
    const started = startBook(next, now)
    if (!started.ok) return null
    this.books.set(next.eventId, started.value)
    return started.value
  }

  async invalidate(
    eventId: EventId,
    reason: BookStaleReason,
    now: Date,
  ): Promise<AlbumBook | null> {
    const book = this.books.get(eventId)
    if (book === undefined) return null
    const next = invalidateBook(book, reason, now)
    this.set(next)
    return next
  }

  async recoverRunning(): Promise<number> {
    let recovered = 0
    for (const [eventId, book] of this.books) {
      if (book.status !== 'running') continue
      this.books.set(eventId, { ...book, status: 'queued', startedAt: null, plan: null })
      recovered += 1
    }
    return recovered
  }

  async countRequestsSince(eventId: EventId, since: Date): Promise<number> {
    return this.requests.filter(
      (request) =>
        request.eventId === eventId && request.at.getTime() >= since.getTime() && !request.refunded,
    ).length
  }

  async firstRequestSince(eventId: EventId, since: Date): Promise<Date | null> {
    const times = this.requests
      .filter(
        (request) =>
          request.eventId === eventId &&
          request.at.getTime() >= since.getTime() &&
          !request.refunded,
      )
      .map((request) => request.at.getTime())
    return times.length === 0 ? null : new Date(Math.min(...times))
  }

  async listExpired(now: Date): Promise<readonly EventId[]> {
    return [...this.books.values()]
      .filter((book) => book.expiresAt !== null && book.expiresAt.getTime() <= now.getTime())
      .map((book) => book.eventId)
  }

  async listDoneEventIds(): Promise<readonly EventId[]> {
    return [...this.books.values()].filter((book) => hasFile(book.status)).map((b) => b.eventId)
  }

  async listDoneWithPrintEventIds(): Promise<readonly EventId[]> {
    return [...this.books.values()]
      .filter((book) => hasFile(book.status) && book.printByteSize !== null)
      .map((book) => book.eventId)
  }

  async listActiveEventIds(): Promise<readonly EventId[]> {
    return [...this.books.values()].filter((book) => isActive(book.status)).map((b) => b.eventId)
  }

  async doneBytes(): Promise<number> {
    return [...this.books.values()]
      .filter((book) => hasFile(book.status))
      .reduce((sum, book) => sum + (book.byteSize ?? 0) + (book.printByteSize ?? 0), 0)
  }

  async delete(eventId: EventId): Promise<void> {
    this.books.delete(eventId)
  }
}
