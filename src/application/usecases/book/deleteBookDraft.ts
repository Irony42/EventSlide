import type { DomainError } from '../../../domain/shared/errors'
import type { EventId } from '../../../domain/shared/ids'
import { ok, type Result } from '../../../domain/shared/result'
import { openBookDraft, type BookDraftDeps } from './bookDraftAccess'

/**
 * `DELETE /book/draft` (spec 47): "Revenir au livre automatique". Only the draft goes: the book (a finished PDF included) is left
 * as it is, and `DELETE /book` leaves the draft. Idempotent. The signal says `revision` 0: no draft.
 */
export type DeleteBookDraft = (input: {
  readonly eventId: EventId
}) => Promise<Result<void, DomainError>>

export const makeDeleteBookDraft =
  (deps: BookDraftDeps): DeleteBookDraft =>
  async ({ eventId }) => {
    const opened = await openBookDraft(deps, eventId, 'write')
    if (!opened.ok) return opened
    await deps.drafts.delete(eventId)
    deps.bus.publish({ type: 'book.draftChanged', eventId, revision: 0 })
    return ok(undefined)
  }
