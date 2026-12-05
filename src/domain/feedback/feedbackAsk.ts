import type { EventId } from '../shared/ids'

/**
 * Which evening an account is asked about, if any (spec 43, section 2.2, ADR 0025).
 *
 * **One ask per account, not per evening.** The evening is the most recent finished one among those of the clients the
 * account owns. What the account answered decides the rest:
 *
 * - a feedback given: never asked again;
 * - "never": never asked again;
 * - "later": the card is gone, and comes back only for **another** evening that finished **after** that decision. The
 *   evening answered "later" is never offered again, even when a late photograph or a reopening moves its end past it.
 */

export const ASK_CHOICES = ['later', 'never'] as const

export type AskChoice = (typeof ASK_CHOICES)[number]

export const isAskChoice = (value: unknown): value is AskChoice =>
  typeof value === 'string' && (ASK_CHOICES as readonly string[]).includes(value)

export interface AskDecision {
  readonly choice: AskChoice
  readonly eventId: EventId
  readonly decidedAt: Date
}

/** An evening that finished and may be asked about. */
export interface FinishedCandidate {
  readonly eventId: EventId
  readonly finishedAt: Date
}

export interface AskHistory {
  /** The account has a feedback of its own. */
  readonly gaveFeedback: boolean
  readonly decision: AskDecision | null
}

/** The evening to ask about, or `null`. Ties on the instant go to the lower id, so the answer never depends on a read order. */
export const chooseAsk = <T extends FinishedCandidate>(
  candidates: readonly T[],
  history: AskHistory,
): T | null => {
  if (history.gaveFeedback || history.decision?.choice === 'never') return null
  const since = history.decision?.decidedAt.getTime() ?? Number.NEGATIVE_INFINITY
  let best: T | null = null
  for (const candidate of candidates) {
    const at = candidate.finishedAt.getTime()
    if (at <= since || candidate.eventId === history.decision?.eventId) continue
    if (
      best === null ||
      at > best.finishedAt.getTime() ||
      (at === best.finishedAt.getTime() && candidate.eventId < best.eventId)
    ) {
      best = candidate
    }
  }
  return best
}
