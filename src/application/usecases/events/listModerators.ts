import type { DomainError } from '../../../domain/shared/errors'
import type { EventId, UserId } from '../../../domain/shared/ids'
import { ok, type Result } from '../../../domain/shared/result'
import type { MembershipRepository, MembershipWithUser } from '../../ports/userRepository'
import { requireEventRole } from '../shared/eventRole'

/**
 * Who has the console for this event.
 *
 * Owners and co-hosts (`inviteModerators`). A moderator is someone handed a laptop for the evening;
 * the list of who else holds it, with their addresses, is the hosts' own view of their event and
 * not part of moderating photos. A co-host reads every member's address, the owner's included: it
 * is the screen they use to manage moderators, and host-level information the owner sees too.
 *
 * Scoped to one event by the port itself, so an owner of the corporate gala cannot read
 * the wedding's memberships even by guessing its id.
 */

export interface ListModeratorsInput {
  readonly eventId: EventId
  readonly actorId: UserId
}

export interface ListModeratorsDeps {
  readonly memberships: MembershipRepository
}

export type ListModerators = (
  input: ListModeratorsInput,
) => Promise<Result<readonly MembershipWithUser[], DomainError>>

export const makeListModerators =
  ({ memberships }: ListModeratorsDeps): ListModerators =>
  async ({ eventId, actorId }) => {
    const allowed = await requireEventRole(memberships, eventId, actorId, 'inviteModerators')
    if (!allowed.ok) return allowed

    return ok(await memberships.listForEvent(eventId))
  }
