import { bookZoneOf } from '../../../domain/book/bookTime'
import { checkBookSize } from '../../../domain/book/bookCaps'
import { createDraft } from '../../../domain/book/bookDraft'
import { DomainError } from '../../../domain/shared/errors'
import type { EventId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import { bookOptionsOfSettings, type BookDraftSettings } from './bookDraftOptions'
import {
  messagesWanted,
  openBookDraft,
  stateOfDraft,
  type BookDraftDeps,
  type BookDraftState,
} from './bookDraftAccess'
import { readBookProgramme } from './readBookProgramme'

/**
 * `POST /book/draft` (spec 47): the host starts editing. The draft is the plan `composeBook` makes from the settings sent
 * (the v2 body of `POST /book`), its pages named, nothing edited yet. An existing book is left as it is (a finished PDF stays
 * downloadable). `book.draftExists` when the event already has a draft, `book.empty` with nothing published.
 */
export type CreateBookDraft = (
  input: { readonly eventId: EventId } & BookDraftSettings,
) => Promise<Result<BookDraftState, DomainError>>

export const makeCreateBookDraft =
  (deps: BookDraftDeps): CreateBookDraft =>
  async ({ eventId, ...settings }) => {
    const opened = await openBookDraft(deps, eventId, 'write')
    if (!opened.ok) return opened
    if ((await deps.drafts.find(eventId)) !== null) {
      return err(DomainError.conflict('book.draftExists'))
    }
    const options = bookOptionsOfSettings(
      { ...settings, timeZone: bookZoneOf(opened.value.timeZone, settings.timeZone) },
      opened.value.settings.wallLanguage,
      deps.policy.printEnabled,
    )
    if (!options.ok) return options

    const now = deps.clock.now()
    const read = await deps.readFacts(
      eventId,
      now,
      messagesWanted(options.value, deps.policy.maxMessages),
    )
    if (read.input.photos.length === 0) return err(DomainError.conflict('book.empty'))
    if (options.value.selection.kind === 'all') {
      const size = checkBookSize(read.input.photos.length, deps.policy.maxPhotos)
      if (!size.ok) return size
    }
    // Composed with the programme, like the automatic book: its moments name the chapters (spec 53, P1).
    const programme = await readBookProgramme(deps.invites, eventId)
    const draft = createDraft({ ...read.input, programme: programme.slots }, options.value, now)
    if (!(await deps.drafts.create(eventId, draft, now))) {
      return err(DomainError.conflict('book.draftExists'))
    }
    deps.bus.publish({ type: 'book.draftChanged', eventId, revision: draft.revision })
    return ok(stateOfDraft(deps, draft, read))
  }
