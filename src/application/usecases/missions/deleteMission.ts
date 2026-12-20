import { DomainError } from '../../../domain/shared/errors'
import type { EventId, MissionId, UserId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { EventBus } from '../../ports/eventBus'
import type { EventRepository } from '../../ports/eventRepository'
import type { MissionRepository } from '../../ports/missionRepository'
import type { MembershipRepository } from '../../ports/userRepository'
import type { InvalidateBook } from '../book/invalidateAlbumBook'
import { requireEditable, requireEventRole, requireWritable } from '../shared/eventRole'

/**
 * The host removes a prompt from the list.
 *
 * **It removes a prompt and never a photograph.** The photographs filed under it are
 * unfiled — `ON DELETE SET NULL` in the schema, asserted on both implementations by the
 * port's contract suite — and stay in the album, in the queue, in the export and on the
 * wall exactly as they were. They are ordinary photographs, which is §2.1's own rule
 * about what happens to a mission's photographs afterwards.
 *
 * **It leaves a running challenge alone** (spec 18; spec 10 stopped it): a challenge has its own
 * frozen text and counts the photographs that name it, so it needs no mission behind it. Its
 * `mission_id` goes to `NULL` by the foreign key.
 *
 * The lookup before the delete is not ceremony: `delete` is idempotent by contract, so
 * without it a host deleting somebody else's mission id would be answered `204` and
 * learn that ids from another event are silently accepted here.
 */

export interface DeleteMissionInput {
  readonly eventId: EventId
  readonly missionId: MissionId
  readonly actorId: UserId
}

export interface DeleteMissionDeps {
  readonly events: EventRepository
  readonly missions: MissionRepository
  readonly memberships: MembershipRepository
  readonly bus: EventBus
  /** Spec 49: a book may hold this mission's pages (retires it, and repairs the draft). */
  readonly invalidateBook?: InvalidateBook | undefined
}

export type DeleteMission = (input: DeleteMissionInput) => Promise<Result<void, DomainError>>

export const makeDeleteMission =
  ({ events, missions, memberships, bus, invalidateBook }: DeleteMissionDeps): DeleteMission =>
  async ({ eventId, missionId, actorId }) => {
    const event = await events.findById(eventId)
    if (event === null) return err(DomainError.notFound('event.notFound'))

    const allowed = await requireEventRole(memberships, eventId, actorId, 'manageEvent')
    if (!allowed.ok) return allowed

    const writable = requireWritable(event)
    if (!writable.ok) return writable

    const editable = requireEditable(event)
    if (!editable.ok) return editable

    const mission = await missions.findById(eventId, missionId)
    if (mission === null) return err(DomainError.notFound('mission.notFound'))

    // A challenge has its own frozen text (spec 18): it goes on when its mission is deleted.
    // The book first, as for a removed photograph: a failure leaves a book needlessly stale, never one that prints a gone mission.
    await invalidateBook?.(eventId, 'missionChanged')
    await missions.delete(eventId, missionId)
    // The draft is read against the published facts: repaired once the mission is gone.
    await invalidateBook?.(eventId, 'missionChanged')
    bus.publish({ type: 'mission.changed', eventId })

    return ok(undefined)
  }
