import { AuditEntry } from '../../../domain/audit/auditEntry'
import { canRemoveMember, minimumRoleFor } from '../../../domain/events/eventRole'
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
 * A host takes the console back from someone, or steps back from it.
 *
 * The membership row goes; the account does not. A moderator invited for one wedding
 * may be an owner of their own events, and deleting the user would take those with it.
 *
 * **Who may remove whom is the target's business as much as the actor's.** The door is
 * `inviteModerators` (owners and co-hosts), and then `canRemoveMember(actorRole, targetRole,
 * isSelf)` reads the row about to go: an owner removes anyone, a co-host removes a moderator or
 * themself and never an owner or another co-host. This used to be a delete of **any** row for
 * whoever passed the owner's door; with a second role that passes the door, it would be an
 * owner takeover.
 *
 * **An event is never left without an owner.** Removing the last one would leave the album with
 * nobody able to change its retention, rotate its join code, or delete it — and no route through
 * which to appoint a new owner, since handing out roles is itself a host's action. So the last
 * owner is refused, and the host has to appoint a co-owner before stepping back.
 *
 * Audited (`event.memberRemoved`, with the role that was held, not the person).
 */

export interface RemoveMemberInput {
  readonly eventId: EventId
  /** The signed-in host doing the removing. Their role is checked on this event only. */
  readonly actorId: UserId
  /** Whose membership goes. May be the actor's own — a host may step back. */
  readonly userId: UserId
}

export interface RemoveMemberDeps {
  readonly events: EventRepository
  readonly memberships: MembershipRepository
  /** The browsers the member asked to be told on (spec 30, lot 4): they go with the membership. */
  readonly pushSubscriptions: Pick<PushSubscriptionRepository, 'removeForMember'>
  readonly audit: AuditRecorder
  readonly clock: Clock
}

export type RemoveMember = (input: RemoveMemberInput) => Promise<Result<void, DomainError>>

export const makeRemoveMember =
  ({ events, memberships, pushSubscriptions, audit, clock }: RemoveMemberDeps): RemoveMember =>
  async ({ eventId, actorId, userId }) => {
    const event = await events.findById(eventId)
    if (event === null) return err(DomainError.notFound('event.notFound'))

    const allowed = await requireEventRole(memberships, eventId, actorId, 'inviteModerators')
    if (!allowed.ok) return allowed

    const writable = requireWritable(event)
    if (!writable.ok) return writable

    // The **row**, not the authority, because this is the row about to be deleted.
    // `roleFor` refuses a disabled account, which would leave a host unable to tidy a
    // switched-off moderator out of their own event — told `membership.notFound` about a
    // person their moderator list is still showing them.
    //
    // Scoped by `(eventId, userId)`, so a membership this person holds on another event
    // is a miss here rather than a row this host can delete.
    const target = await memberships.membershipFor(eventId, userId)
    if (target === null) return err(DomainError.notFound('membership.notFound'))

    if (!canRemoveMember(allowed.value, target.role, actorId === userId)) {
      return err(
        DomainError.forbidden('auth.forbidden', { required: minimumRoleFor('manageCohosts') }),
      )
    }

    if (target.role === 'owner' && (await memberships.countByRole(eventId, 'owner')) <= 1) {
      return err(DomainError.conflict('membership.lastOwner'))
    }

    const entry = AuditEntry.create({
      at: clock.now(),
      actor: { kind: 'member', userId: actorId },
      action: 'event.memberRemoved',
      subject: { type: 'event', id: event.id },
      clientId: event.clientId,
      details: { role: target.role },
    })
    if (!entry.ok) return entry
    // Write-ahead, like every audited host act: no removal without the line saying who did it.
    await audit.record(entry.value)

    await memberships.revoke(eventId, userId)
    // Whoever leaves the event stops being told about its replies: no stale row waits for the next message.
    await pushSubscriptions.removeForMember(eventId, userId)

    return ok(undefined)
  }
