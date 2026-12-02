import type { EventId } from '../../domain/shared/ids'

/**
 * What the server has seen of an event's preparation (spec 38): one date per fact, `null` while it
 * has not happened. An event with no row has every date `null`.
 */
export interface PreparationRecord {
  readonly appearanceAckAt: Date | null
  readonly moderationAckAt: Date | null
  readonly printOpenedAt: Date | null
  readonly wallSeenAt: Date | null
  readonly dismissedAt: Date | null
}

/** The facts a date is recorded for. The first date wins: a fact happens once. */
export type PreparationFact = 'appearance' | 'moderation' | 'print' | 'wall'

export interface PreparationRepository {
  /** The record of an event, all `null` for one that has no row. Never a row of another event. */
  find(eventId: EventId): Promise<PreparationRecord>

  /**
   * Records when a fact happened, **keeping the first date** (idempotent), and creating the row on
   * the first write. An event that does not exist records nothing.
   */
  acknowledge(eventId: EventId, fact: PreparationFact, at: Date): Promise<void>

  /** Hides the checklist (`at`) or shows it again (`null`). */
  setDismissed(eventId: EventId, at: Date | null): Promise<void>
}
