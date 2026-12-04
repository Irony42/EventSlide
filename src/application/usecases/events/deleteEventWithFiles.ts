import type { EventId } from '../../../domain/shared/ids'
import type { BookFileStore } from '../../ports/bookFileStore'
import type { EventRepository } from '../../ports/eventRepository'
import type { ExportFileStore } from '../../ports/exportFileStore'
import type { MediaStore } from '../../ports/mediaStore'

export interface DeleteEventWithFilesDeps {
  readonly events: Pick<EventRepository, 'deleteUnlessHeld'>
  readonly media: Pick<MediaStore, 'deleteEvent'>
  /** The photo book's PDF, outside the event's folder (spec 04): deleted explicitly. */
  readonly bookFiles?: Pick<BookFileStore, 'delete'> | undefined
  /** The verified archive's ZIP, outside the event's folder (spec 22): deleted explicitly, whatever its state. */
  readonly exportFiles?: Pick<ExportFileStore, 'delete'> | undefined
}

/**
 * - `deleted`: the row and the files are gone.
 * - `held`: the operator holds this event's purge (launch review S5): nothing was touched.
 * - `mediaFailed`: the row is gone and the media folder could not be removed; `sweepOrphanedMedia` collects
 *   what no row names once it is old enough.
 */
export type DeleteEventOutcome = 'deleted' | 'held' | 'mediaFailed'

/**
 * Deletes one event with everything it holds, with no actor and no question asked: the caller has decided
 * (the retention sweep, an operator's erasure of a client).
 *
 * **The row first, conditionally, then the bytes** (launch review S5): the delete refuses a held row in the
 * same statement, and the bytes are only touched once it answered `true`, so the files of a held event are
 * never removed, whatever happened since the caller read it. `ON DELETE CASCADE` takes the photographs,
 * guests, reactions and memberships in the same transaction. The book and the archive go on their own and
 * their failure is swallowed: a file no row names is collected by its own sweep, and must not hide whether
 * the photographs went. A failure of the row's deletion itself rejects.
 */
export const deleteEventWithFiles = async (
  { events, media, bookFiles, exportFiles }: DeleteEventWithFilesDeps,
  eventId: EventId,
): Promise<DeleteEventOutcome> => {
  if (!(await events.deleteUnlessHeld(eventId))) return 'held'
  await bookFiles?.delete(eventId).catch(() => undefined)
  await exportFiles?.delete(eventId).catch(() => undefined)
  try {
    await media.deleteEvent(eventId)
  } catch {
    return 'mediaFailed'
  }
  return 'deleted'
}
