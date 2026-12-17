import type { Event } from '../../../domain/events/event'
import type { EventStatus } from '../../../domain/events/eventStatus'
import { can, minimumRoleFor } from '../../../domain/events/eventRole'
import { DomainError } from '../../../domain/shared/errors'
import type { EventId, UserId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { ClientRepository } from '../../ports/clientRepository'
import type { Clock } from '../../ports/clock'
import type { EventBus } from '../../ports/eventBus'
import type { EventRepository } from '../../ports/eventRepository'
import type { InvalidateExport } from '../exports/invalidateAlbumExport'
import type { MembershipRepository } from '../../ports/userRepository'
import { ceilingsOf } from '../clients/clientContextOf'
import type { EraseTestSession } from '../preparation/eraseTestSession'
import type { EraseWallRemote } from '../wallRemote/releaseWallRemote'
import { requireEventRole, requireWritable } from '../shared/eventRole'

/**
 * Open the doors, close the party, archive the album.
 *
 * The legality of a transition is not decided here — `Event.transitionTo` owns the
 * table, and it is also what stamps `closedAt` and therefore starts the retention
 * clock, stamps `openedAt` on the first opening, and refuses an opening the client's
 * ceilings do not allow. This use case authorizes, persists and announces; re-implementing the table
 * would give the projector and the console two different ideas of what `archived` means.
 *
 * Owner only: `closed` stops every guest upload and `archived` is terminal.
 */

export interface ChangeEventStatusInput {
  readonly eventId: EventId
  readonly actorId: UserId
  readonly status: EventStatus
}

export interface ChangeEventStatusDeps {
  readonly events: EventRepository
  /**
   * For the ceilings of the event's client (roadmap §10.5): `live_allowed` and
   * `max_live_days`. Read only for an event that has a client — see `clientContextOf`.
   */
  readonly clients: ClientRepository
  readonly memberships: MembershipRepository
  readonly bus: EventBus
  readonly clock: Clock
  /**
   * Retires the verified archive the box may hold when a closed event is reopened (spec 22): the
   * album goes on growing, so an archive of it proves nothing, and reopening clears the deadline it
   * was bounded by. Awaited, and before the new status is saved.
   */
  readonly invalidateExport?: InvalidateExport
  /**
   * Erases the rehearsal (spec 38, section 4.4): **opening the doors, closing or archiving erases it
   * first**, before the row says the event moved, so no real guest ever finds a test photograph on
   * a live wall. Absent in a composition with no rehearsal.
   */
  readonly eraseTestSession?: EraseTestSession
  /**
   * Erases the wall remote control's state (spec 40, ADR 0023) when the event **leaves `live`**: a
   * reopened event starts with no pause, no featured photograph and the QR card shown. Absent in a
   * composition with no remote control.
   */
  readonly eraseWallRemote?: EraseWallRemote
}

export type ChangeEventStatus = (
  input: ChangeEventStatusInput,
) => Promise<Result<Event, DomainError>>

export const makeChangeEventStatus =
  ({
    events,
    clients,
    memberships,
    bus,
    clock,
    invalidateExport,
    eraseTestSession,
    eraseWallRemote,
  }: ChangeEventStatusDeps): ChangeEventStatus =>
  async ({ eventId, actorId, status }) => {
    const event = await events.findById(eventId)
    if (event === null) return err(DomainError.notFound('event.notFound'))

    const allowed = await requireEventRole(memberships, eventId, actorId, 'manageEvent')
    if (!allowed.ok) return allowed

    // Open and close are the evening's work, a co-host's too. Archiving is terminal and tiers the
    // media off, so it is the owner's (`archiveEvent`): asked on the target, not on the route.
    if (status === 'archived' && !can(allowed.value, 'archiveEvent')) {
      return err(
        DomainError.forbidden('auth.forbidden', { required: minimumRoleFor('archiveEvent') }),
      )
    }

    const writable = requireWritable(event)
    if (!writable.ok) return writable

    // The client's ceilings go **into** the transition: whether an event may go live is the
    // entity's rule (`live_allowed`, and the window `opened_at + max_live_days` that bounds
    // `closed → live`), so it answers with the same error from here and from the schedule
    // sweep. `null` — an event with no client — is today's lifecycle, unchanged.
    const ceilings = await ceilingsOf(clients, event)
    const updated = event.transitionTo(status, clock.now(), ceilings)
    if (!updated.ok) return updated

    if (event.status === 'closed' && updated.value.status === 'live') {
      await invalidateExport?.(eventId, 'reopened')
    }
    // Before the row moves: a status that really changes ends the rehearsal.
    if (updated.value.status !== event.status) await eraseTestSession?.(eventId)
    // Leaving `live` ends the remote control's hold, before the row says so and again once it does (a
    // command that slipped in between is erased too): the same two-sided bracket as the rehearsal.
    const leavesLive = event.status === 'live' && updated.value.status !== 'live'
    if (leavesLive) await eraseWallRemote?.(eventId)
    await events.save(updated.value)
    if (leavesLive) await eraseWallRemote?.(eventId)
    // And again once it has: a rehearsal started in the gap between the first erasure and the save (the draft
    // still accepted one) must not survive into a live wall. Idempotent, and the sweep is the last net.
    if (updated.value.status !== event.status) await eraseTestSession?.(eventId)
    // The wall listens for this: a projector left running unattended has to notice on
    // its own that the event it is playing was closed or archived.
    bus.publish({
      type: 'event.statusChanged',
      eventId: updated.value.id,
      status: updated.value.status,
    })

    return ok(updated.value)
  }
