import { DomainError } from '../../../domain/shared/errors'
import type { EventId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import {
  messagesWanted,
  openBookDraft,
  stateOfDraft,
  type BookDraftDeps,
  type BookDraftState,
} from './bookDraftAccess'

/**
 * `GET /book/draft` (spec 47): the host's draft, repaired against what is published now (**fail closed**: a photograph or
 * a message that left is never shown, whether or not the repair already ran), with its proof and the tray. Writes
 * nothing: the repair that persists comes from the removal paths, and the next edit saves what this read already hides.
 * `book.notFound` when the event has no draft.
 */
export type GetBookDraft = (input: {
  readonly eventId: EventId
  readonly trayOffset?: number
}) => Promise<Result<BookDraftState, DomainError>>

export const makeGetBookDraft =
  (deps: BookDraftDeps): GetBookDraft =>
  async ({ eventId, trayOffset }) => {
    const opened = await openBookDraft(deps, eventId, 'read')
    if (!opened.ok) return opened
    const stored = await deps.drafts.find(eventId)
    if (stored === null) return err(DomainError.notFound('book.notFound'))
    const read = await deps.readFacts(
      eventId,
      deps.clock.now(),
      messagesWanted(stored.options, deps.policy.maxMessages),
    )
    return ok(stateOfDraft(deps, stored, read, trayOffset))
  }
