import type { Event } from '../../../domain/events/event'
import { can } from '../../../domain/events/eventRole'
import { DomainError } from '../../../domain/shared/errors'
import type { EventId, UserId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { EventRepository } from '../../ports/eventRepository'
import type { MembershipRepository } from '../../ports/userRepository'
import { requireReachable } from '../shared/eventRole'

/**
 * The event of a preparation request, for **its owner and co-hosts** (spec 38, section 3.2).
 *
 * A moderator does not prepare the evening and most lines (the settings, the printing) are not
 * theirs, so the checklist is answered `404 event.notFound` to anybody who cannot manage the event: the
 * answer a stranger gets, which confirms nothing. A write also refuses a suspended client
 * (`client.suspended`), as every host write does; a read goes through, like every read of a
 * frozen client.
 */
export const openPreparation = async (
  { events, memberships }: { events: EventRepository; memberships: MembershipRepository },
  eventId: EventId,
  actorId: UserId,
  access: 'read' | 'write',
): Promise<Result<Event, DomainError>> => {
  const event = await events.findById(eventId)
  if (event === null) return err(DomainError.notFound('event.notFound'))

  const role = await memberships.roleFor(eventId, actorId)
  if (role === null || !can(role, 'manageEvent')) return err(DomainError.notFound('event.notFound'))

  // The operator's take-down is "not there" for anybody; a suspension only stops a write.
  if (event.isTakenDown()) return err(DomainError.notFound('event.notFound'))
  return access === 'write' ? requireReachable(event) : ok(event)
}
