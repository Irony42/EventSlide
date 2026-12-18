import { AuditEntry } from '../../../domain/audit/auditEntry'
import { canChangeMemberRole, type EventRole } from '../../../domain/events/eventRole'
import { DomainError } from '../../../domain/shared/errors'
import type { EventId, UserId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { AuditRecorder } from '../../ports/auditLog'
import type { Clock } from '../../ports/clock'
import type { EventRepository } from '../../ports/eventRepository'
import type { PushSubscriptionRepository } from '../../ports/pushSubscriptionRepository'
import type { MembershipRepository } from '../../ports/userRepository'
import { requireEventRole, requireWritable } from '../shared/eventRole'

/**
 * The owner makes a member a co-host, or a moderator again, without a new invitation.
 *
 * **Owner only** (`manageCohosts`): a co-host who could promote would promote themself. The rules
 * about the target are written here and in `canChangeMemberRole`, not left to the door:
 *
 * - an owner's role is never changed through this (`409 membership.notChangeable`): the owner of
 *   an event is made by creating it, and the last-owner rule has no business being re-argued here;
 * - nobody changes their own row (the owner's own row is an owner row, so this is the same refusal);
 * - a role equal to the one held is a no-op that writes nothing.
 *
 * The row is read with `membershipFor`, which works on a switched-off account (the owner still sees
 * it in the member list), and written back with the same upsert that granted it, so the replies
 * digest settings of the membership survive a change of role.
 *
 * A demotion drops the browsers the member asked to be told on: they were a host's. Nothing else needs
 * to change, because every route, SQL notice filter and gallery link reads the role per request.
 * Audited (`event.memberRoleChanged`, the two roles and nobody's name), written first.
 */

export interface ChangeMemberRoleInput {
  readonly eventId: EventId
  readonly actorId: UserId
  /** Whose role changes. */
  readonly userId: UserId
  readonly role: Extract<EventRole, 'moderator' | 'cohost'>
}

export interface ChangeMemberRoleDeps {
  readonly events: EventRepository
  readonly memberships: MembershipRepository
  readonly pushSubscriptions: Pick<PushSubscriptionRepository, 'removeForMember'>
  readonly audit: AuditRecorder
  readonly clock: Clock
}

export type ChangeMemberRole = (
  input: ChangeMemberRoleInput,
) => Promise<Result<{ readonly role: EventRole }, DomainError>>

export const makeChangeMemberRole =
  ({
    events,
    memberships,
    pushSubscriptions,
    audit,
    clock,
  }: ChangeMemberRoleDeps): ChangeMemberRole =>
  async ({ eventId, actorId, userId, role }) => {
    const event = await events.findById(eventId)
    if (event === null) return err(DomainError.notFound('event.notFound'))

    const allowed = await requireEventRole(memberships, eventId, actorId, 'manageCohosts')
    if (!allowed.ok) return allowed

    const writable = requireWritable(event)
    if (!writable.ok) return writable

    const target = await memberships.membershipFor(eventId, userId)
    if (target === null) return err(DomainError.notFound('membership.notFound'))

    // One authority for who may be re-roled: `canChangeMemberRole`. Only an owner gets here, and an owner's own row
    // is an owner row, so the owner and the self cases are both refused by it.
    if (target.role !== 'owner' && target.role === role) return ok({ role })
    if (!canChangeMemberRole(allowed.value, target.role, role)) {
      return err(DomainError.conflict('membership.notChangeable'))
    }

    const now = clock.now()
    const entry = AuditEntry.create({
      at: now,
      actor: { kind: 'member', userId: actorId },
      action: 'event.memberRoleChanged',
      subject: { type: 'event', id: event.id },
      clientId: event.clientId,
      details: { from: target.role, to: role },
    })
    if (!entry.ok) return entry
    await audit.record(entry.value)

    await memberships.grant({ ...target, role, grantedAt: now })
    if (role === 'moderator') await pushSubscriptions.removeForMember(eventId, userId)

    return ok({ role })
  }
