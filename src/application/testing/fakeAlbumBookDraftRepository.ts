import type { AlbumBookDraftRepository } from '../ports/albumBookDraftRepository'
import type { BookDraft } from '../../domain/book/bookDraft'
import type { EventId } from '../../domain/shared/ids'

/** In-memory `AlbumBookDraftRepository`; the contract suite holds it to the SQLite adapter. */
export class FakeAlbumBookDraftRepository implements AlbumBookDraftRepository {
  private readonly drafts = new Map<EventId, BookDraft>()
  private readonly updated = new Map<EventId, Date>()

  async summary(eventId: EventId): Promise<{ revision: number; updatedAt: Date } | null> {
    const draft = this.drafts.get(eventId)
    const updatedAt = this.updated.get(eventId)
    return draft === undefined || updatedAt === undefined
      ? null
      : { revision: draft.revision, updatedAt }
  }

  async find(eventId: EventId): Promise<BookDraft | null> {
    const draft = this.drafts.get(eventId)
    return draft === undefined ? null : structuredClone(draft)
  }

  async create(eventId: EventId, draft: BookDraft, now: Date): Promise<boolean> {
    if (this.drafts.has(eventId)) return false
    this.drafts.set(eventId, structuredClone(draft))
    this.updated.set(eventId, now)
    return true
  }

  async save(
    eventId: EventId,
    draft: BookDraft,
    expectedRevision: number,
    now: Date,
  ): Promise<boolean> {
    if (this.drafts.get(eventId)?.revision !== expectedRevision) return false
    if (draft.revision <= expectedRevision) return false
    this.drafts.set(eventId, structuredClone(draft))
    this.updated.set(eventId, now)
    return true
  }

  async delete(eventId: EventId): Promise<void> {
    this.drafts.delete(eventId)
    this.updated.delete(eventId)
  }
}
