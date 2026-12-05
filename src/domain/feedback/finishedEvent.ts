import type { EventStatus } from '../events/eventStatus'
import { MS_PER_DAY } from '../shared/time'

/**
 * When an evening is **finished** (spec 43, section 2.1, ADR 0025). Nobody closes the wall, so an evening is finished
 * when it lived and then went quiet:
 *
 * - it was opened (`openedAt`);
 * - its guests sent at least {@link FINISHED_MIN_PHOTOS} photographs or clips, the rehearsal's excluded (the caller
 *   counts them so);
 * - and it is `closed` or `archived`, **or** its last photograph is {@link QUIET_MS} old or more.
 *
 * Its **instant of end** is the closing for a closed one, else the last photograph plus {@link QUIET_MS}. It stays
 * worth asking about for {@link OFFER_WINDOW_MS} after that instant: nobody is asked about last year's party.
 */

export const FINISHED_MIN_PHOTOS = 10
/** Four hours without a photograph: the party is over (Pierre, 05/12: an evening rarely sees a photo after that). */
export const QUIET_MS = 4 * 60 * 60 * 1000
export const OFFER_WINDOW_MS = 60 * MS_PER_DAY

export interface FinishFacts {
  readonly status: EventStatus
  readonly openedAt: Date | null
  readonly closedAt: Date | null
  /** The photographs and clips sent by guests, the rehearsal's excluded. */
  readonly guestPhotoCount: number
  /** When the last of them was received, `null` with none. */
  readonly lastPhotoAt: Date | null
}

/** The instant the evening ended, or `null` when it is not finished at `now`. */
export const finishedAt = (facts: FinishFacts, now: Date): Date | null => {
  if (facts.openedAt === null || facts.guestPhotoCount < FINISHED_MIN_PHOTOS) return null
  const quietFrom =
    facts.lastPhotoAt === null ? null : new Date(facts.lastPhotoAt.getTime() + QUIET_MS)
  const shut = facts.status === 'closed' || facts.status === 'archived'
  const end = shut ? (facts.closedAt ?? quietFrom) : quietFrom
  return end === null || end.getTime() > now.getTime() ? null : end
}

/** Finished, and not so long ago that asking would be odd. */
export const offerableFinish = (facts: FinishFacts, now: Date): Date | null => {
  const end = finishedAt(facts, now)
  if (end === null) return null
  return now.getTime() - end.getTime() > OFFER_WINDOW_MS ? null : end
}
