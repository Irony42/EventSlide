import { canonicalJson, repairDraft } from '../../../domain/book/bookEditPlan'
import type { BookDraftRepairer } from '../../ports/bookDraftRepairer'
import type { AlbumBookDraftRepository } from '../../ports/albumBookDraftRepository'
import type { Clock } from '../../ports/clock'
import type { EventBus } from '../../ports/eventBus'
import type { Logger } from '../../ports/logger'
import { saveNextRevision } from './bookDraftAccess'
import type { ReadBookFacts } from './readBookFacts'

/** How many times a repair starts again when the host (or another repair) moved the revision under it (spec 47, 4.5). */
export const BOOK_REPAIR_ATTEMPTS = 5

export interface RepairBookDraftDeps {
  readonly drafts: AlbumBookDraftRepository
  readonly readFacts: ReadBookFacts
  readonly bus: EventBus
  readonly clock: Clock
  readonly logger: Logger
  /** `BOOK_MAX_MESSAGES`. */
  readonly maxMessages: number
}

/** Only the class of an error, never its message: it could carry a guest's words. */
const causeName = (cause: unknown): string => (cause instanceof Error ? cause.name : 'unknown')

/**
 * The real `BookDraftRepairer` (spec 47, 4.5): takes what left the evening out of the draft, once the removal paths have retired
 * the validated book. `removed` names the ids the caller is taking out **now** (a photograph is still published while its
 * removal path calls this); the published album is read for the rest.
 *
 * It reads the draft again and tries at most {@link BOOK_REPAIR_ATTEMPTS} times when the revision moved meanwhile, writes
 * nothing when the draft was already clean, and **never throws**: a failure is logged without any text and the fail-closed read
 * keeps showing the draft without what left.
 */
export const makeBookDraftRepairer = (deps: RepairBookDraftDeps): BookDraftRepairer => ({
  async repair(eventId, removed) {
    try {
      // Most events have no draft: do not read the album for them (a bulk removal calls this once per photograph).
      if ((await deps.drafts.summary(eventId)) === null) return
      // The facts are read once: a retry repairs against them, and a later removal runs its own repair (the fail-closed read covers the gap).
      const read = await deps.readFacts(eventId, deps.clock.now(), deps.maxMessages)
      for (let attempt = 0; attempt < BOOK_REPAIR_ATTEMPTS; attempt += 1) {
        const stored = await deps.drafts.find(eventId)
        if (stored === null) return
        const repaired = repairDraft(stored, read.facts, removed ?? {})
        if (canonicalJson(repaired) === canonicalJson(stored)) return
        const saved = await saveNextRevision(deps, eventId, stored, repaired)
        if (saved.ok) return
      }
      deps.logger.warn('could not repair the book draft: its revision kept moving', {
        eventId,
        attempts: BOOK_REPAIR_ATTEMPTS,
      })
    } catch (cause) {
      deps.logger.warn('could not repair the book draft', { eventId, cause: causeName(cause) })
    }
  },
})
