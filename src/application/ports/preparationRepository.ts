import type { RetractableKey } from '../../domain/preparation/preparationItems'
import type { EventId, PhotoId } from '../../domain/shared/ids'

/**
 * What the server has seen of an event's preparation (spec 38): one date per fact, `null` while it
 * has not happened. An event with no row has every date `null`.
 */
export interface PreparationRecord {
  readonly appearanceAckAt: Date | null
  readonly moderationAckAt: Date | null
  readonly printOpenedAt: Date | null
  readonly wallSeenAt: Date | null
  /** When the wall last served the rehearsal's photograph: a dated fact that survives its erasure. */
  readonly testWallServedAt: Date | null
  readonly dismissedAt: Date | null
  /** "Pas d'invitation": the host's agreement that the evening has none (spec 41). */
  readonly invitationsDeclinedAt: Date | null
}

/** The rehearsal in progress: its token is never stored, only its digest (spec 38, section 4.1). */
export interface TestSessionRecord {
  readonly tokenHash: string
  readonly expiresAt: Date
  /** The photograph the session produced, or `null` while none was sent. One per session. */
  readonly photoId: PhotoId | null
}

/** The facts a date is recorded for. The first date wins: a fact happens once. */
export type PreparationFact = 'appearance' | 'moderation' | 'print' | 'wall' | 'invitations'

export interface PreparationRepository {
  /** The record of an event, all `null` for one that has no row. Never a row of another event. */
  find(eventId: EventId): Promise<PreparationRecord>

  /**
   * Records when a fact happened, **keeping the first date** (idempotent), and creating the row on
   * the first write. An event that does not exist records nothing.
   */
  acknowledge(eventId: EventId, fact: PreparationFact, at: Date): Promise<void>

  /**
   * Replaces the date of a fact by `at` **only if it is exactly `instead`**: the agreement the creation wrote
   * for a model becomes the host's own (spec 54, 5.14). Any other date, or none, is left alone.
   */
  restate(eventId: EventId, fact: 'moderation', instead: Date, at: Date): Promise<void>

  /**
   * Takes an agreement back (the date goes to `null`): only "Pas d'invitation" can be. Idempotent; the
   * other facts are untouched.
   */
  retract(eventId: EventId, fact: RetractableKey): Promise<void>

  /** Hides the checklist (`at`) or shows it again (`null`). */
  setDismissed(eventId: EventId, at: Date | null): Promise<void>

  /** The rehearsal that stands for this event, or `null`. It may have expired: the sweep erases it. */
  findTestSession(eventId: EventId): Promise<TestSessionRecord | null>

  /**
   * Begins a rehearsal: the digest of its token and its expiry, with no photograph yet. It replaces
   * any session the event had (the caller erased that one first). `test_wall_served_at` is kept.
   */
  startTestSession(eventId: EventId, tokenHash: string, expiresAt: Date): Promise<void>

  /**
   * Records the session's photograph, **once**: it answers `true` only if this session (named by its
   * digest) is the event's current one and has none yet. Two photographs sent at the same moment,
   * or one sent to a session that has been replaced, find `false` and the loser is erased.
   */
  attachTestPhoto(eventId: EventId, tokenHash: string, photoId: PhotoId): Promise<boolean>

  /** Ends the session's record (token, expiry, photograph) and keeps the dated wall fact. */
  clearTestSession(eventId: EventId): Promise<void>

  /**
   * Records that the wall served the rehearsal's photograph, sent at `photoSentAt`. Written when
   * there is no date yet or the one held is older than that photograph, so a second rehearsal can
   * reach "on the wall" and the wall's polling writes once per photograph.
   */
  markTestWallServed(eventId: EventId, at: Date, photoSentAt: Date): Promise<void>

  /** Every event that holds a session, expired or not, for the sweep. */
  listTestSessions(): Promise<readonly { readonly eventId: EventId; readonly expiresAt: Date }[]>
}
