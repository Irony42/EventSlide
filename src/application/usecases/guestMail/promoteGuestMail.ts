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
 * - `held`: it did not leave now (the day's budget, a ceiling) and waits in the queue;
 * - `unsent`: the relay refused it or something failed: it is not retried, the page remains;
 * - `none`: nothing was written to this guest (no address, no relay, the box or the invitation does not mail, the guest stopped).
 *
 * It never throws.
 */

export type PromotionMail = 'sent' | 'held' | 'unsent' | 'none'

export interface PromoteGuestMail {
  announce(input: {
    readonly event: Event
    readonly invite: GuestInvite
    readonly rsvp: GuestRsvp
    readonly now: Date
  }): Promise<PromotionMail>
}

export const makePromoteGuestMail = (deps: QueuedMailDeps): PromoteGuestMail => ({
  async announce({ event, invite, rsvp, now }) {
    try {
      const { startsAt } = invite.content
      if (!deps.mailer.canDeliver || startsAt === null) return 'none'
      if ((await deps.contacts.findByRsvp(event.id, rsvp.id)) === null) return 'none'
      const key = `promoted@${rsvp.updatedAt.toISOString()}`
      const dueUntil = guestMailFreshUntil('promoted', now, startsAt)
      await deps.ledger.enqueue(rsvp.id, event.id, 'promoted', key, dueUntil)
      const outcome = await deliverQueuedMail(
        deps,
        event,
        invite,
        { rsvpId: rsvp.id, kind: 'promoted', key, dueUntil },
        now,
        // The host's own act: the quiet hours are for what the sweep sends on its own.
        false,
      )
      switch (outcome) {
        case 'sent':
          return 'sent'
        case 'budget':
        case 'throttled':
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
      return 'unsent'
    }
  },
})
