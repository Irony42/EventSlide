import type { DomainError } from '../../../domain/shared/errors'
import type { EventId, UserId } from '../../../domain/shared/ids'
import { ok, type Result } from '../../../domain/shared/result'
import type { Clock } from '../../ports/clock'
import type { EventRepository } from '../../ports/eventRepository'
import type { PreparationRepository } from '../../ports/preparationRepository'
import type { MembershipRepository } from '../../ports/userRepository'
import { openPreparation } from './preparationAccess'

/**
 * "Masquer la liste" and "Rouvrir la préparation" (spec 38). The state is the event's and lives on
 * the server, so it follows the host from one device to the next. Hiding keeps every fact.
 */
export interface SetPreparationDismissedInput {
  readonly eventId: EventId
  readonly actorId: UserId
  readonly dismissed: boolean
}

export interface SetPreparationDismissedDeps {
  readonly events: EventRepository
  readonly memberships: MembershipRepository
  readonly preparation: PreparationRepository
  readonly clock: Clock
}

export type SetPreparationDismissed = (
  input: SetPreparationDismissedInput,
) => Promise<Result<void, DomainError>>

export const makeSetPreparationDismissed =
  ({
    events,
    memberships,
    preparation,
    clock,
  }: SetPreparationDismissedDeps): SetPreparationDismissed =>
  async ({ eventId, actorId, dismissed }) => {
    const opened = await openPreparation({ events, memberships }, eventId, actorId, 'write')
    if (!opened.ok) return opened

    await preparation.setDismissed(eventId, dismissed ? clock.now() : null)
    return ok(undefined)
  }
