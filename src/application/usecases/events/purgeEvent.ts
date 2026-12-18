import { DomainError } from '../../../domain/shared/errors'
import type { EventId, UserId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { EventRepository } from '../../ports/eventRepository'
import type { BookFileStore } from '../../ports/bookFileStore'
import type { ExportFileStore } from '../../ports/exportFileStore'
import type { MediaStore } from '../../ports/mediaStore'
import type { MembershipRepository } from '../../ports/userRepository'
import { requireEventRole, requireWritable } from '../shared/eventRole'

/**
 * Delete an event and everything it ever held. Not undoable.
 *
 * Owner only, and there is no confirmation step to model here: the cascade takes every
 * photo, guest, reaction and membership of the event with the row.
 */

export interface PurgeEventInput {
  readonly eventId: EventId
  readonly actorId: UserId
}

export interface PurgeEventDeps {
  readonly events: EventRepository
  readonly memberships: MembershipRepository
  readonly media: MediaStore
  /**
   * The photo book's PDF lives in `MEDIA_ROOT/.books`, outside the event's folder, so
   * `media.deleteEvent` does not reach it (spec 04): the purge deletes it explicitly.
   */
  readonly bookFiles?: Pick<BookFileStore, 'delete'>
  /**
   * The verified archive lives in `MEDIA_ROOT/.exports`, outside the event's folder too (spec 22):
   * the purge deletes it explicitly, **with the album and without looking at its state**. An archive
   * never outlives the album it copies.
   */
  readonly exportFiles?: Pick<ExportFileStore, 'delete'>
}

export type PurgeEvent = (input: PurgeEventInput) => Promise<Result<void, DomainError>>

export const makePurgeEvent =
  ({ events, memberships, media, bookFiles, exportFiles }: PurgeEventDeps): PurgeEvent =>
  async ({ eventId, actorId }) => {
    const event = await events.findById(eventId)
    if (event === null) return err(DomainError.notFound('event.notFound'))

    const allowed = await requireEventRole(memberships, eventId, actorId, 'deleteEvent')
    if (!allowed.ok) return allowed

    const writable = requireWritable(event)
    if (!writable.ok) return writable

    // The operator holds this event's purge, to preserve evidence (launch review S5). The refusal is
    // **the failure a purge can already end in** (`event.mediaPurgeFailed`), not a code that exists
    // only under a hold: the host is not told why (runbook csam.md). The operator-side meaning is
    // in the audit log (`event.purgeHeld`).
    const unavailable = (): Result<never, DomainError> =>
      err(DomainError.unexpected('event.mediaPurgeFailed'))
    if (event.isPurgeHeld()) return unavailable()

    // **The row first, conditionally, then the bytes.** The check above is a read; a hold set
    // after it must still win, so the delete refuses a held row in the same statement and the
    // bytes are only touched once it answered `true`: the files of a held event are never
    // removed, whatever happened since. One statement: `ON DELETE CASCADE` removes the photos,
    // guests, reactions and memberships in the same transaction.
    if (!(await events.deleteUnlessHeld(event.id))) return unavailable()

    // The book first and on its own: a failure here only leaves a file no row names, which the
    // book sweep collects, and must not hide whether the photographs themselves went.
    await bookFiles?.delete(event.id).catch(() => undefined)
    // The archive the same way: a file no row names is collected by the archive sweep.
    await exportFiles?.delete(event.id).catch(() => undefined)
    try {
      await media.deleteEvent(event.id)
    } catch {
      // A read-only media root or a disk that went away. The row is already gone, so the bytes are
      // left for `sweepOrphanedMedia`, which collects what no row names once it is old enough.
      return err(DomainError.unexpected('event.mediaPurgeFailed'))
    }

    return ok(undefined)
  }
