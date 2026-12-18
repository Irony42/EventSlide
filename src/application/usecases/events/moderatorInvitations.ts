import { DomainError } from '../../../domain/shared/errors'
import type { AccountTokenId, EventId, UserId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import type {
  AccountTokenDelivery,
  AccountTokenEventRole,
} from '../../../domain/users/accountToken'
import type { AccountTokenRepository } from '../../ports/accountTokenRepository'
import type { Clock } from '../../ports/clock'
import type { MembershipRepository } from '../../ports/userRepository'
import type { EventRepository } from '../../ports/eventRepository'
import { requireEventRole, requireWritable } from '../shared/eventRole'

/**
 * The moderator invitations of one event that nobody has accepted yet, and how to withdraw one.
 *
 * For owners and co-hosts (`inviteModerators`), like the invitation itself (`registerModerator`): the
 * address typed there is the host's own. A co-host sees the co-host invitations too (it is the same list) but
 * withdraws only moderator ones: withdrawing a co-host invitation is `manageCohosts`, the owner's. An entry says **that** an invitation exists, for whom, and when it ends. It never
 * carries the link: only a digest of it is stored, which is what makes a stolen database useless
 * for accepting invitations. A host who lost the link asks for a new one, which replaces this
 * one (`issueInvitation` revokes the outstanding invitations of the address first).
 */

/** An event has few moderators; this bounds the read, it is not a page size. */
export const PENDING_MODERATOR_INVITATIONS_LIMIT = 50

export interface PendingModeratorInvitation {
  readonly id: AccountTokenId
  readonly email: string
  /** `'mail'`: the address was sent the link. `'link'`: the host was handed it to pass on. */
  readonly delivery: AccountTokenDelivery
  /** What accepting grants: `moderator`, or `cohost` (only an owner may write or withdraw those). */
  readonly role: AccountTokenEventRole
  readonly createdAt: Date
  readonly expiresAt: Date
}

export interface ListModeratorInvitationsInput {
  readonly eventId: EventId
  readonly actorId: UserId
}

export interface ListModeratorInvitationsDeps {
  readonly memberships: Pick<MembershipRepository, 'roleFor'>
  readonly tokens: Pick<AccountTokenRepository, 'listOutstandingForEvent'>
  readonly clock: Clock
}

export type ListModeratorInvitations = (
  input: ListModeratorInvitationsInput,
) => Promise<Result<readonly PendingModeratorInvitation[], DomainError>>

export const makeListModeratorInvitations =
  ({ memberships, tokens, clock }: ListModeratorInvitationsDeps): ListModeratorInvitations =>
  async ({ eventId, actorId }) => {
    const allowed = await requireEventRole(memberships, eventId, actorId, 'inviteModerators')
    if (!allowed.ok) return allowed

    const waiting = await tokens.listOutstandingForEvent(
      eventId,
      clock.now(),
      PENDING_MODERATOR_INVITATIONS_LIMIT,
    )
    return ok(
      waiting.map((token) => ({
        id: token.id,
        email: token.email.value,
        delivery: token.delivery,
        role: token.eventRole === 'cohost' ? 'cohost' : 'moderator',
        createdAt: token.createdAt,
        expiresAt: token.expiresAt,
      })),
    )
  }

export interface RevokeModeratorInvitationInput {
  readonly eventId: EventId
  readonly actorId: UserId
  readonly invitationId: AccountTokenId
}

export interface RevokeModeratorInvitationDeps {
  readonly events: Pick<EventRepository, 'findById'>
  readonly memberships: Pick<MembershipRepository, 'roleFor'>
  readonly tokens: Pick<AccountTokenRepository, 'findById' | 'revokeEventInvitation'>
  readonly clock: Clock
}

export type RevokeModeratorInvitation = (
  input: RevokeModeratorInvitationInput,
) => Promise<Result<void, DomainError>>

export const makeRevokeModeratorInvitation =
  ({
    events,
    memberships,
    tokens,
    clock,
  }: RevokeModeratorInvitationDeps): RevokeModeratorInvitation =>
  async ({ eventId, actorId, invitationId }) => {
    const allowed = await requireEventRole(memberships, eventId, actorId, 'inviteModerators')
    if (!allowed.ok) return allowed

    // A write like the invitation itself: a frozen client's event refuses it.
    const event = await events.findById(eventId)
    if (event === null) return err(DomainError.notFound('event.notFound'))
    const writable = requireWritable(event)
    if (!writable.ok) return writable

    // Read first for the role it would hand out: withdrawing a co-host invitation is the owner's.
    // Scoped by the event, so a host of another event learns nothing about this id.
    const invitation = await tokens.findById(invitationId)
    if (
      invitation === null ||
      invitation.purpose !== 'invitation' ||
      invitation.eventId !== eventId
    ) {
      return err(DomainError.notFound('invitation.notFound'))
    }
    if (invitation.eventRole === 'cohost') {
      const owner = await requireEventRole(memberships, eventId, actorId, 'manageCohosts')
      if (!owner.ok) return owner
    }

    const revoked = await tokens.revokeEventInvitation(invitationId, eventId, clock.now())
    return revoked ? ok(undefined) : err(DomainError.notFound('invitation.notFound'))
  }
