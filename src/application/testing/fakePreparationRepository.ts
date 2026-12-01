import type { EventId } from '../../domain/shared/ids'
import type {
  PreparationFact,
  PreparationRecord,
  PreparationRepository,
} from '../ports/preparationRepository'

const EMPTY: PreparationRecord = {
  appearanceAckAt: null,
  moderationAckAt: null,
  printOpenedAt: null,
  wallSeenAt: null,
  dismissedAt: null,
}

const FIELD: Readonly<Record<PreparationFact, keyof PreparationRecord>> = {
  appearance: 'appearanceAckAt',
  moderation: 'moderationAckAt',
  print: 'printOpenedAt',
  wall: 'wallSeenAt',
}

/** `PreparationRepository` in memory. Events that exist are declared with `withEvents`. */
export class FakePreparationRepository implements PreparationRepository {
  private readonly records = new Map<EventId, PreparationRecord>()
  private readonly events = new Set<EventId>()

  withEvents(...ids: readonly EventId[]): this {
    for (const id of ids) this.events.add(id)
    return this
  }

  async find(eventId: EventId): Promise<PreparationRecord> {
    return this.records.get(eventId) ?? EMPTY
  }

  async acknowledge(eventId: EventId, fact: PreparationFact, at: Date): Promise<void> {
    if (!this.events.has(eventId)) return
    const current = this.records.get(eventId) ?? EMPTY
    const field = FIELD[fact]
    if (current[field] !== null) return
    this.records.set(eventId, { ...current, [field]: at })
  }

  async setDismissed(eventId: EventId, at: Date | null): Promise<void> {
    if (!this.events.has(eventId)) return
    this.records.set(eventId, { ...(this.records.get(eventId) ?? EMPTY), dismissedAt: at })
  }
}
