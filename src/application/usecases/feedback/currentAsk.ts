import { chooseAsk, type FinishedCandidate } from '../../../domain/feedback/feedbackAsk'
import { OFFER_WINDOW_MS, QUIET_MS, offerableFinish } from '../../../domain/feedback/finishedEvent'
import type { UserId } from '../../../domain/shared/ids'
import type { FeedbackCandidate, HostFeedbackRepository } from '../../ports/hostFeedbackRepository'

/** A finished evening an account may be asked about, with the instant it ended. */
export interface AskedEvening extends FinishedCandidate {
  readonly candidate: FeedbackCandidate
}

export type CurrentAskReader = Pick<
  HostFeedbackRepository,
  'listCandidates' | 'findByUser' | 'decisionOf'
>

/** The loose bound the repository reads with: the domain then judges each evening exactly. */
export const candidatesNotBefore = (now: Date): Date =>
  new Date(now.getTime() - OFFER_WINDOW_MS - QUIET_MS)

/** The finished, still offered evenings among candidates, each with its end. */
export const offeredEvenings = (
  candidates: readonly FeedbackCandidate[],
  now: Date,
): readonly AskedEvening[] =>
  candidates.flatMap((candidate) => {
    const end = offerableFinish(candidate, now)
    return end === null ? [] : [{ eventId: candidate.eventId, finishedAt: end, candidate }]
  })

/**
 * The evening an account is asked about right now, or `null` (spec 43, section 2.2): the most recent finished one of the
 * clients it owns, unless it gave a feedback, said "never", or said "later" and nothing finished since.
 */
export const currentAsk = async (
  reader: CurrentAskReader,
  userId: UserId,
  now: Date,
): Promise<AskedEvening | null> => {
  const candidates = await reader.listCandidates({ userId, notBefore: candidatesNotBefore(now) })
  return chooseAsk(offeredEvenings(candidates, now), {
    gaveFeedback: (await reader.findByUser(userId)) !== null,
    decision: await reader.decisionOf(userId),
  })
}
