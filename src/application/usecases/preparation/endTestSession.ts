import type { DomainError } from '../../../domain/shared/errors'
import type { EventId, UserId } from '../../../domain/shared/ids'
import { ok, type Result } from '../../../domain/shared/result'
import type { EventRepository } from '../../ports/eventRepository'
import type { MembershipRepository } from '../../ports/userRepository'
import type { EraseTestSession } from './eraseTestSession'
import { openPreparation } from './preparationAccess'

/**
 * "Oui, tout marche" and "Effacer maintenant": the host ends the rehearsal and its photograph, its
 * guest and its files are erased on the spot (spec 38). Idempotent: ending what is not there is
 * success. The checklist's line stays ticked, because it is a dated fact.
 *
 * Not refused to a suspended client: erasing is the one write that gives data back, and the sweep
 * would erase it within twenty minutes anyway.
 */
export interface EndTestSessionInput {
  readonly eventId: EventId
  readonly actorId: UserId
}

export interface EndTestSessionDeps {
  readonly events: EventRepository
  readonly memberships: MembershipRepository
  readonly erase: EraseTestSession
}

export type EndTestSession = (input: EndTestSessionInput) => Promise<Result<void, DomainError>>

export const makeEndTestSession =
  ({ events, memberships, erase }: EndTestSessionDeps): EndTestSession =>
  async ({ eventId, actorId }) => {
    const opened = await openPreparation({ events, memberships }, eventId, actorId, 'read')
    if (!opened.ok) return opened

    await erase(eventId)
    return ok(undefined)
  }
