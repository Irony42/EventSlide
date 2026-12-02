import {
  isAcknowledgeableKey,
  type AcknowledgeableKey,
} from '../../../domain/preparation/preparationItems'
import { DomainError } from '../../../domain/shared/errors'
import type { EventId, UserId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { Clock } from '../../ports/clock'
import type { EventRepository } from '../../ports/eventRepository'
import type { PreparationRepository } from '../../ports/preparationRepository'
import type { MembershipRepository } from '../../ports/userRepository'
import { openPreparation } from './preparationAccess'

/**
 * The host states a fact of the checklist (spec 38, section 3.3): "Garder celle-ci" (`appearance`),
 * "Garder ce réglage" (`moderation`), or the kit opened for printing (`print`). Idempotent: the first
 * date stays. Any other key is `400 preparation.keyInvalid`: the wall is the server's own
 * observation and no client may claim it.
 */
export interface AcknowledgePreparationInput {
  readonly eventId: EventId
  readonly actorId: UserId
  readonly key: unknown
}

export interface AcknowledgePreparationDeps {
  readonly events: EventRepository
  readonly memberships: MembershipRepository
  readonly preparation: PreparationRepository
  readonly clock: Clock
}

export type AcknowledgePreparation = (
  input: AcknowledgePreparationInput,
) => Promise<Result<{ readonly key: AcknowledgeableKey }, DomainError>>

export const makeAcknowledgePreparation =
  ({
    events,
    memberships,
    preparation,
    clock,
  }: AcknowledgePreparationDeps): AcknowledgePreparation =>
  async ({ eventId, actorId, key }) => {
    const opened = await openPreparation({ events, memberships }, eventId, actorId, 'write')
    if (!opened.ok) return opened
    if (!isAcknowledgeableKey(key)) return err(DomainError.invalid('preparation.keyInvalid'))

    await preparation.acknowledge(eventId, key, clock.now())
    return ok({ key })
  }
