import { isRetractableKey, type RetractableKey } from '../../../domain/preparation/preparationItems'
import { DomainError } from '../../../domain/shared/errors'
import type { EventId, UserId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { EventRepository } from '../../ports/eventRepository'
import type { PreparationRepository } from '../../ports/preparationRepository'
import type { MembershipRepository } from '../../ports/userRepository'
import { openPreparation } from './preparationAccess'

/**
 * The host takes an agreement back (spec 41): "Pas d'invitation" is undone and the line is to do
 * again. Only that agreement can be taken back, the others are facts (`400 preparation.keyInvalid`).
 * Idempotent: retracting what was never agreed is a success.
 */
export interface RetractPreparationInput {
  readonly eventId: EventId
  readonly actorId: UserId
  readonly key: unknown
}

export interface RetractPreparationDeps {
  readonly events: EventRepository
  readonly memberships: MembershipRepository
  readonly preparation: PreparationRepository
}

export type RetractPreparation = (
  input: RetractPreparationInput,
) => Promise<Result<{ readonly key: RetractableKey }, DomainError>>

export const makeRetractPreparation =
  ({ events, memberships, preparation }: RetractPreparationDeps): RetractPreparation =>
  async ({ eventId, actorId, key }) => {
    const opened = await openPreparation({ events, memberships }, eventId, actorId, 'write')
    if (!opened.ok) return opened
    if (!isRetractableKey(key)) return err(DomainError.invalid('preparation.keyInvalid'))

    await preparation.retract(eventId, key)
    return ok({ key })
  }
