import type { Event } from '../../../domain/events/event'
import type { GuestInvite } from '../../../domain/guestInvites/guestInvite'
import { guestMailFreshUntil } from '../../../domain/guestMail/guestMailFreshness'
import type { GuestRsvp } from '../../../domain/guestRsvps/rsvp'
import { deliverQueuedMail, type QueuedMailDeps } from './queuedGuestMail'

/**
 * G3, "Place confirmée" (spec 45, section 3.1): the host moved a reply from the waiting list to `yes`, and the guest who gave
 * an address is told.
 *
 * The mail is **queued in the host's request** (`enqueue`, key `promoted@<the reply's updated_at>`, due until 72 hours
 * later and never after the start) and **tried at once**; what the budget or the ceilings refuse is replayed by
 * `sweepGuestMails` while it is valid. The host's answer says what became of it:
 *
 * - `sent`: the relay took it;
 * - `held`: it did not leave now (the day's budget, a ceiling, a store that failed before the claim) and waits in the queue: the
 *   sweep tries it again, so the host is never told "unsent" for a mail that may still leave;
 * - `unsent`: the relay refused it, or it could not be queued at all: nothing will send it, the page remains;
 * - `none`: nothing was written to this guest (no address, no relay, the box or the invitation does not mail, the guest stopped).
 *
 * It never throws.
 */

const PROMOTED_PREFIX = 'promoted@'

/** How long the host's request waits for the relay before answering `held` (the delivery goes on and settles the row). */
export const PROMOTION_SEND_WAIT_MS = 5000

/** Starts a timer and answers how to cancel it. Injected so a test moves no real time. */
export type PromotionTimer = (ms: number, fire: () => void) => () => void

const realTimer: PromotionTimer = (ms, fire) => {
  const handle = setTimeout(fire, ms)
  return () => clearTimeout(handle)
}

export type PromotionMail = 'sent' | 'held' | 'unsent' | 'none'

export interface PromoteGuestMail {
  /**
   * Whether a promotion of a reply that gave an address would write to the guest **now**: a relay, a start date (the page the
   * mail points to is served only with one) and the gate open for the kind (the feature, the invitation's switch, its
   * cancellation, the event and its client). The page reads it to say what the button does; the guest's own address and stop
   * are the reply's (`hasMail`).
   */
  canAnnounce(event: Event, invite: GuestInvite): Promise<boolean>

  announce(input: {
    readonly event: Event
    readonly invite: GuestInvite
    readonly rsvp: GuestRsvp
    readonly now: Date
  }): Promise<PromotionMail>
}

export const makePromoteGuestMail = (
  deps: QueuedMailDeps,
  timer: PromotionTimer = realTimer,
): PromoteGuestMail => ({
  async canAnnounce(event, invite) {
    try {
      return (
        deps.mailer.canDeliver &&
        invite.content.startsAt !== null &&
        (await deps.gate(event.id, 'promoted'))
      )
    } catch {
      return false
    }
  },

  async announce({ event, invite, rsvp, now }) {
    let queued = false
    try {
      const { startsAt } = invite.content
      if (!deps.mailer.canDeliver || startsAt === null) return 'none'
      if ((await deps.contacts.findByRsvp(event.id, rsvp.id)) === null) return 'none'
      const key = `${PROMOTED_PREFIX}${rsvp.updatedAt.toISOString()}`
      const dueUntil = guestMailFreshUntil('promoted', now, startsAt)
      // A reply promoted, demoted and promoted again gets one "place confirmed", not one per round: what still waits for an
      // earlier round is settled, and a mail that already left makes the later rounds silent.
      await deps.ledger.settleQueued(rsvp.id, 'promoted', PROMOTED_PREFIX, key, now)
      if (await deps.ledger.hasSentWithPrefix(rsvp.id, 'promoted', PROMOTED_PREFIX)) return 'none'
      await deps.ledger.enqueue(rsvp.id, event.id, 'promoted', key, dueUntil)
      queued = true
      const attempt = deliverQueuedMail(
        deps,
        event,
        invite,
        { rsvpId: rsvp.id, kind: 'promoted', key, dueUntil },
        now,
        // The host's own act: the quiet hours are for what the sweep sends on its own.
        false,
      )
      // A relay that is slow must not hold the host's request: after a while the answer is `held`, and the attempt goes on in
      // the background and settles the row as it always does (a later sweep finds it settled, or still queued if it never ran).
      const outcome = await new Promise<Awaited<typeof attempt> | 'late'>((resolve, reject) => {
        const cancel = timer(PROMOTION_SEND_WAIT_MS, () => resolve('late'))
        attempt.then(resolve, reject).finally(cancel)
      })
      switch (outcome) {
        case 'sent':
          return 'sent'
        case 'budget':
        case 'throttled':
        case 'unclaimed':
        case 'late':
          return 'held'
        case 'refused':
        case 'failed':
          return 'unsent'
        default:
          return 'none'
      }
    } catch (error) {
      deps.logger.error('a promotion mail failed', {
        error: error instanceof Error ? error.name : 'unknown',
      })
      // Queued, the row stays pending and the sweep tries it again; not queued, nothing will send it.
      return queued ? 'held' : 'unsent'
    }
  },
})
