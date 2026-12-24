import { bookZoneOf } from '../../../domain/book/bookTime'
import { repairDraft } from '../../../domain/book/bookEditPlan'
import { recompose, type RecomposeReport } from '../../../domain/book/bookRecompose'
import { DomainError } from '../../../domain/shared/errors'
import type { EventId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import { bookOptionsOfSettings, type BookDraftSettings } from './bookDraftOptions'
import {
  messagesWanted,
  openBookDraft,
  saveNextRevision,
  stateOfDraft,
  type BookDraftDeps,
  type BookDraftState,
} from './bookDraftAccess'
import { readBookProgramme } from './readBookProgramme'

/**
 * `PUT /book/draft/options` (spec 47, 4.6): new settings for the draft, at the revision the page saw. The style alone keeps the
 * plan when every page stays valid; otherwise the book is composed again with what the host decided kept (photographs taken
 * out, messages unticked, the quote, texts, captions, focal points, cover, dedication) and the pages arranged by hand made again.
 *
 * `dryRun` writes nothing and says what would be lost, for the confirmation message. The state it answers is the draft as it
 * **would** be.
 */
export type RecomposeBookDraft = (
  input: {
    readonly eventId: EventId
    readonly revision: number
    readonly dryRun: boolean
  } & { readonly settings: BookDraftSettings },
) => Promise<Result<BookDraftState & { readonly report: RecomposeReport }, DomainError>>

export const makeRecomposeBookDraft =
  (deps: BookDraftDeps): RecomposeBookDraft =>
  async ({ eventId, revision, dryRun, settings }) => {
    const started = deps.clock.now().getTime()
    const opened = await openBookDraft(deps, eventId, 'write')
    if (!opened.ok) return opened
    const stored = await deps.drafts.find(eventId)
    if (stored === null) return err(DomainError.notFound('book.notFound'))
    if (stored.revision !== revision) return err(DomainError.conflict('book.draftConflict'))
    const options = bookOptionsOfSettings(
      { ...settings, timeZone: bookZoneOf(opened.value.timeZone, settings.timeZone) },
      opened.value.settings.wallLanguage,
      deps.policy.printEnabled,
    )
    if (!options.ok) return options

    // The messages of both the old and the new settings, so that nothing the old plan holds is judged gone for want of a read.
    const read = await deps.readFacts(
      eventId,
      deps.clock.now(),
      Math.max(
        messagesWanted(stored.options, deps.policy.maxMessages),
        messagesWanted(options.value, deps.policy.maxMessages),
      ),
    )
    const published = repairDraft(stored, read.facts)
    // A plan composed again takes its chapter names from the programme as it stands now (spec 53, P1).
    const programme = await readBookProgramme(deps.invites, eventId)
    const result = recompose(published, options.value, {
      ...read.input,
      programme: programme.slots,
    })

    let next = result.draft
    if (!dryRun) {
      const saved = await saveNextRevision(deps, eventId, stored, result.draft)
      if (!saved.ok) return saved
      next = saved.value
      deps.logger.info('book draft recomposed', {
        eventId,
        revision: next.revision,
        planKept: result.report.planKept,
        durationMs: deps.clock.now().getTime() - started,
      })
    }
    return ok({ ...stateOfDraft(deps, next, read), report: result.report })
  }
