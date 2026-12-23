import type { RetractableKey } from '../../domain/preparation/preparationItems'
import type { EventId, PhotoId } from '../../domain/shared/ids'
import type {
  PreparationFact,
  PreparationRecord,
  PreparationRepository,
  TestSessionRecord,
} from '../ports/preparationRepository'

const EMPTY: PreparationRecord = {
  appearanceAckAt: null,
  moderationAckAt: null,
  printOpenedAt: null,
  wallSeenAt: null,
  testWallServedAt: null,
  dismissedAt: null,
  invitationsDeclinedAt: null,
}

const FIELD: Readonly<Record<PreparationFact, keyof PreparationRecord>> = {
  appearance: 'appearanceAckAt',
  moderation: 'moderationAckAt',
  print: 'printOpenedAt',
  wall: 'wallSeenAt',
  invitations: 'invitationsDeclinedAt',
}

/** `PreparationRepository` in memory. Events that exist are declared with `withEvents`. */
export class FakePreparationRepository implements PreparationRepository {
  private readonly records = new Map<EventId, PreparationRecord>()
  private readonly events = new Set<EventId>()
  private readonly sessions = new Map<EventId, TestSessionRecord>()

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

  async restate(eventId: EventId, fact: 'moderation', instead: Date, at: Date): Promise<void> {
    const current = this.records.get(eventId)
    const field = FIELD[fact]
    if (current === undefined || current[field]?.getTime() !== instead.getTime()) return
    this.records.set(eventId, { ...current, [field]: at })
  }

  async retract(eventId: EventId, fact: RetractableKey): Promise<void> {
    const current = this.records.get(eventId)
    if (current === undefined) return
    this.records.set(eventId, { ...current, [FIELD[fact]]: null })
  }

  async setDismissed(eventId: EventId, at: Date | null): Promise<void> {
    if (!this.events.has(eventId)) return
    this.records.set(eventId, { ...(this.records.get(eventId) ?? EMPTY), dismissedAt: at })
  }

  async findTestSession(eventId: EventId): Promise<TestSessionRecord | null> {
    return this.sessions.get(eventId) ?? null
  }

  async startTestSession(eventId: EventId, tokenHash: string, expiresAt: Date): Promise<void> {
    if (!this.events.has(eventId)) return
    this.sessions.set(eventId, { tokenHash, expiresAt, photoId: null })
  }

  async attachTestPhoto(eventId: EventId, tokenHash: string, photoId: PhotoId): Promise<boolean> {
    const session = this.sessions.get(eventId)
    if (session === undefined || session.tokenHash !== tokenHash || session.photoId !== null) {
      return false
    }
    this.sessions.set(eventId, { ...session, photoId })
    return true
  }

  async clearTestSession(eventId: EventId): Promise<void> {
    this.sessions.delete(eventId)
  }

  async markTestWallServed(eventId: EventId, at: Date, photoSentAt: Date): Promise<void> {
    if (!this.events.has(eventId)) return
    const current = this.records.get(eventId) ?? EMPTY
    const held = current.testWallServedAt
    if (held !== null && held.getTime() >= photoSentAt.getTime()) return
    this.records.set(eventId, { ...current, testWallServedAt: at })
  }

  async listTestSessions(): Promise<
    readonly { readonly eventId: EventId; readonly expiresAt: Date }[]
  > {
    return [...this.sessions.entries()].map(([eventId, session]) => ({
      eventId,
      expiresAt: session.expiresAt,
    }))
  }
}
