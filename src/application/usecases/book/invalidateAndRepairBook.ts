import type { BookDraftRepairer } from '../../ports/bookDraftRepairer'
import type { Logger } from '../../ports/logger'
import type { InvalidateBook } from './invalidateAlbumBook'

/**
 * The hook the removal paths receive (spec 47, 4.5): retire the validated book first, then take
 * what was removed out of the host's draft. The order matters: a failed repair leaves the book
 * already retired, and the fail-closed read hides the removed id from the draft meanwhile.
 *
 * Never throws, whatever either step does. A failed repair is logged without any text.
 * A caption edit removes nothing: it only retires the file.
 */
/** Only the error class, never its message: a message could carry a guest's words. */
const causeName = (cause: unknown): string => (cause instanceof Error ? cause.name : 'unknown')

export const makeInvalidateAndRepairBook =
  (deps: {
    readonly invalidate: InvalidateBook
    readonly repairer: BookDraftRepairer
    readonly logger: Logger
  }): InvalidateBook =>
  async (eventId, reason, removed) => {
    try {
      await deps.invalidate(eventId, reason, removed)
    } catch (cause) {
      deps.logger.warn('could not retire a photo book', {
        eventId,
        cause: causeName(cause),
      })
    }
    if (reason === 'captionChanged') return
    try {
      await deps.repairer.repair(eventId, removed)
    } catch (cause) {
      deps.logger.warn('could not repair the book draft; the fail-closed read hides what left', {
        eventId,
        cause: causeName(cause),
      })
    }
  }
