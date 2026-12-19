import type { BookDraft } from '../../domain/book/bookDraft'
import type { EventId } from '../../domain/shared/ids'

/**
 * The host's draft of the photo book (spec 47): at most one per event, kept apart from the book row (a finished PDF stays
 * downloadable while the host edits). It holds ids and the host's own words, never a guest's text.
 *
 * Every method is scoped by `eventId`. The draft goes with its event (cascade), and `delete` is idempotent.
 */
export interface AlbumBookDraftRepository {
  find(eventId: EventId): Promise<BookDraft | null>

  /** What the book page needs to say a draft exists: its revision and when it last changed, without reading its pages. */
  summary(eventId: EventId): Promise<{ readonly revision: number; readonly updatedAt: Date } | null>

  /** Writes the first draft of the event; `false` (nothing written) when it already has one. */
  create(eventId: EventId, draft: BookDraft, now: Date): Promise<boolean>

  /**
   * Replaces the draft, **and takes `draft.revision` as the new revision**, only while the stored revision is still
   * `expectedRevision` **and the new one is greater** (a revision never repeats): two organisers never overwrite each other in silence. `false` (nothing written) when the
   * revision moved or the draft is gone.
   */
  save(eventId: EventId, draft: BookDraft, expectedRevision: number, now: Date): Promise<boolean>

  delete(eventId: EventId): Promise<void>
}
