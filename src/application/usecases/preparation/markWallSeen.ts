import type { EventId } from '../../../domain/shared/ids'
import type { Clock } from '../../ports/clock'
import type { PreparationRepository } from '../../ports/preparationRepository'

/**
 * The public wall's stream of an event stayed open past its first heartbeat (spec 38, line 4): a
 * real screen, not a missed click. No actor, no answer: the server's own observation, recorded once
 * (the first date stays) and never claimed by a client.
 */
export interface MarkWallSeenDeps {
  readonly preparation: PreparationRepository
  readonly clock: Clock
}

export type MarkWallSeen = (eventId: EventId) => Promise<void>

export const makeMarkWallSeen =
  ({ preparation, clock }: MarkWallSeenDeps): MarkWallSeen =>
  async (eventId) => {
    await preparation.acknowledge(eventId, 'wall', clock.now())
  }
