import { applyBookEdit, type BookEdit } from '../../../domain/book/bookEditPlan'
import { DomainError } from '../../../domain/shared/errors'
import type { EventId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import {
  messagesWanted,
  openBookDraft,
  saveNextRevision,
  stateOfDraft,
  type BookDraftDeps,
  type BookDraftState,
} from './bookDraftAccess'

/**
 * `POST /book/draft/edits` (spec 47): one operation on the draft, at the revision the page saw.
 *
 * `book.draftConflict` (409) when the revision moved, whoever moved it, or when an operation to restore no longer fits;
 * `book.editInvalid` (400) when the operation breaks an invariant or names an id outside the event, without saying whether that
 * id exists elsewhere. The answer carries the `inverse`: undo sends it, and redo sends the `inverse` that undo was answered.
 * Sending the operation itself again would name its new pages otherwise, and a later step may name them.
 *
 * Logged: the operation's name, the new revision, the time taken and the count of red points. Never a text, a caption, a name
 * or an id of a message.
 */
export type EditBookDraft = (input: {
  readonly eventId: EventId
  readonly revision: number
  readonly edit: BookEdit
}) => Promise<Result<BookDraftState & { readonly inverse: BookEdit }, DomainError>>

export const makeEditBookDraft =
  (deps: BookDraftDeps): EditBookDraft =>
  async ({ eventId, revision, edit }) => {
    const started = deps.clock.now().getTime()
    const opened = await openBookDraft(deps, eventId, 'write')
    if (!opened.ok) return opened
    const stored = await deps.drafts.find(eventId)
    if (stored === null) return err(DomainError.notFound('book.notFound'))
    if (stored.revision !== revision) return err(DomainError.conflict('book.draftConflict'))

    const read = await deps.readFacts(
      eventId,
      deps.clock.now(),
      messagesWanted(stored.options, deps.policy.maxMessages),
    )
    const applied = applyBookEdit(stored, edit, read.facts)
    if (!applied.ok) return applied
    const saved = await saveNextRevision(deps, eventId, stored, applied.value.draft)
    if (!saved.ok) return saved

    const state = stateOfDraft(deps, saved.value, read)
    deps.logger.info('book draft edited', {
      eventId,
      op: edit.op,
      revision: saved.value.revision,
      durationMs: deps.clock.now().getTime() - started,
      blocking: state.proof.block.length,
    })
    return ok({ ...state, inverse: applied.value.inverse })
  }
