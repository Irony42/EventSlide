import { pickCoverPhoto } from '../../../domain/book/bookCover'
import { bookZoneOf } from '../../../domain/book/bookTime'
import { DomainError } from '../../../domain/shared/errors'
import type { EventId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { GuestRepository } from '../../ports/guestRepository'
import type { MissionRepository } from '../../ports/missionRepository'
import { messagesWanted, openBookDraft, type BookDraftDeps } from './bookDraftAccess'
import type { BookPreview } from './bookPreviewModel'
import { presentBookPages } from './presentBookPages'
import { readPresentWords } from './readPresentWords'
import { readBookProgramme } from './readBookProgramme'
import { repairDraft, withPresentCounts } from '../../../domain/book/bookEditPlan'

/**
 * `GET /book/draft/preview` (spec 47, section 6): the pages of the host's draft as the preview draws them, with the host's
 * words applied, where each text comes from, and which texts fit. The draft is repaired against what is published now
 * first (fail closed, like `GET /book/draft`): a photograph or a message that left is never shown. Writes nothing.
 * `book.notFound` when the event has no draft, `book.empty` when every photograph has left it (the host took them out, or
 * the guests did): there is no cover to draw. A moderator reads it: it carries captions, first names and guest-book words.
 */
export type PreviewBookDraft = (input: {
  readonly eventId: EventId
}) => Promise<Result<BookPreview, DomainError>>

export interface PreviewBookDraftDeps extends BookDraftDeps {
  readonly guests: Pick<GuestRepository, 'findNamesByIds'>
  readonly missions: Pick<MissionRepository, 'findByIds'>
}

export const makePreviewBookDraft =
  (deps: PreviewBookDraftDeps): PreviewBookDraft =>
  async ({ eventId }) => {
    const opened = await openBookDraft(deps, eventId, 'read')
    if (!opened.ok) return opened
    const event = opened.value
    const stored = await deps.drafts.find(eventId)
    if (stored === null) return err(DomainError.notFound('book.notFound'))
    const read = await deps.readFacts(
      eventId,
      deps.clock.now(),
      messagesWanted(stored.options, deps.policy.maxMessages),
    )
    const draft = repairDraft(stored, read.facts)
    if (pickCoverPhoto(draft.plan) === null) return err(DomainError.conflict('book.empty'))
    const programme = await readBookProgramme(deps.invites, eventId)
    // A draft made before the evening had its date is still drawn in the evening's zone.
    const options = {
      ...draft.options,
      timeZone: bookZoneOf(event.timeZone, draft.options.timeZone),
    }
    // The draft keeps the counts of the day it was made; the pages say today's, as the PDF will.
    const plan = withPresentCounts(
      draft.plan,
      read.input.counts,
      read.facts,
      options.includeGuestbook,
      draft.edits.removedPhotos,
    )
    const { names, prompts } = await readPresentWords(deps, {
      eventId,
      plan: draft.plan,
      options,
      rows: read.input.photos,
      extraMissions: draft.edits.hiddenMissions,
      messageAuthors: new Map([...read.messageTexts].map(([id, m]) => [id, m.guestId])),
    })
    return ok(
      presentBookPages(
        plan,
        {
          options,
          rows: read.input.photos,
          captions: read.captions,
          messages: read.messageTexts,
          autoFocals: read.autoFocals,
          videos: read.input.counts.videos,
          voices: read.input.counts.voices,
          startsAt: event.startsAt ?? null,
          accentHue: event.settings.theme.accentHue,
          bookSeed: eventId,
          programme: programme.labels,
        },
        { names, prompts, edits: draft.edits },
        deps.measurer,
      ),
    )
  }
