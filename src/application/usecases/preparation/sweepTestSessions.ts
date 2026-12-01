import { isTestSessionOpen } from '../../../domain/preparation/testSession'
import type { EventId } from '../../../domain/shared/ids'
import type { Clock } from '../../ports/clock'
import type { EventRepository } from '../../ports/eventRepository'
import type { GuestRepository } from '../../ports/guestRepository'
import type { PhotoRepository } from '../../ports/photoRepository'
import type { PreparationRepository } from '../../ports/preparationRepository'
import type { EraseTestSession } from './eraseTestSession'

/**
 * Erases every rehearsal that has run out (spec 38, section 4.4): the scheduler's job, every minute,
 * and once at start-up with `everything` (a box that restarts, or restores a backup, holds no
 * rehearsal of the evening before).
 *
 * It erases, per event:
 * - a session whose time is up (the bound is the session's own, `isTestSessionOpen`);
 * - an open session of an event that no longer accepts a rehearsal (the status change erased it; this
 *   is the backstop);
 * - **what no open session names**: a rehearsal's photograph or guest still in the tables with no
 *   session, which is what a crash between ending a session and erasing its rows, or a restored
 *   backup, leaves behind.
 *
 * The worst time a rehearsal's photograph stays in the database is therefore its twenty minutes plus
 * one tick of this job. A failure on one event is reported and does not stop the others.
 */
export interface SweepTestSessionsDeps {
  readonly events: Pick<EventRepository, 'findById'>
  readonly preparation: Pick<PreparationRepository, 'listTestSessions'>
  readonly photos: Pick<PhotoRepository, 'listEventsHoldingTest'>
  readonly guests: Pick<GuestRepository, 'listEventsHoldingTest'>
  readonly erase: EraseTestSession
  readonly clock: Clock
  readonly onFailure?: (eventId: EventId, cause: unknown) => void
}

export interface SweepTestSessionsInput {
  /** At start-up: erase every rehearsal, open or not. */
  readonly everything?: boolean
}

export type SweepTestSessions = (input?: SweepTestSessionsInput) => Promise<number>

export const makeSweepTestSessions =
  ({
    events,
    preparation,
    photos,
    guests,
    erase,
    clock,
    onFailure,
  }: SweepTestSessionsDeps): SweepTestSessions =>
  async ({ everything = false } = {}) => {
    const now = clock.now()
    const sessions = await preparation.listTestSessions()
    const open = new Set<EventId>(
      sessions
        .filter((session) => isTestSessionOpen(session, now))
        .map((session) => session.eventId),
    )
    const due = new Set<EventId>(
      sessions.filter((session) => !open.has(session.eventId)).map((session) => session.eventId),
    )
    for (const eventId of [
      ...(await photos.listEventsHoldingTest()),
      ...(await guests.listEventsHoldingTest()),
    ]) {
      // Rows with no open session to name them: nothing is rehearsing, they are leftovers.
      if (!open.has(eventId)) due.add(eventId)
    }
    // A session that is open for an event that no longer accepts a rehearsal (closed, archived, taken
    // down, its client suspended): the status change erased it, and this is the backstop.
    for (const eventId of open) {
      const event = await events.findById(eventId)
      if (event === null || !event.acceptsTestUpload()) due.add(eventId)
    }
    if (everything) for (const eventId of open) due.add(eventId)

    let erased = 0
    for (const eventId of due) {
      try {
        await erase(eventId)
        erased += 1
      } catch (cause) {
        onFailure?.(eventId, cause)
      }
    }
    return erased
  }
