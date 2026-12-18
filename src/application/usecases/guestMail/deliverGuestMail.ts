import { addressKey } from '../../../domain/guestMail/guestAddress'
import type { GuestMailKind } from '../../../domain/guestMail/guestMailKind'
import {
  GUEST_MAILS_PER_ADDRESS_PER_DAY,
  GUEST_MAILS_PER_EVENT_PER_DAY,
  RECEIPTS_PER_ADDRESS_PER_DAY,
  RECOVERS_PER_ADDRESS_PER_DAY,
  throttleScopeOfAddress,
  throttleScopeOfEvent,
} from '../../../domain/guestMail/guestMailLimits'
import { guestMailRecipients } from '../../../domain/guestMail/guestMailRecipients'
import type { GuestRsvp } from '../../../domain/guestRsvps/rsvp'
import type { OutgoingMail } from '../../../domain/mail/outgoingMail'
import { budgetDayOf } from '../../../domain/notices/mailPreferences'
import type { EventId, GuestRsvpId } from '../../../domain/shared/ids'
import { EmailAddress } from '../../../domain/users/emailAddress'
import type { GuestContact, GuestContactRepository } from '../../ports/guestContactRepository'
import type { GuestMailLedger } from '../../ports/guestMailLedger'
import type { GuestMailThrottle } from '../../ports/guestMailThrottle'
import type { GuestRsvpRepository } from '../../ports/guestRsvpRepository'
import type { Logger } from '../../ports/logger'
import type { MailBudget } from '../../ports/mailBudget'
import type { Mailer } from '../../ports/mailer'

/**
 * **The order every mail to a guest follows** (spec 45, ADR 0030), in one place so no mail invents its own. It is
 * `deliverNotice`'s order (spec 32) for one recipient, with the reply and its address **read again just before the
 * send**:
 *
 * 1. **no relay** (`Mailer.canDeliver` is false): nothing happens and nothing is noted, the feature does not exist;
 * 2. the **gate** (`GuestMailDeps.gate`): the feature, the invitation's switch, its cancellation, the event and its client
 *    say whether this event may be written to for this kind; closed, the mail is noted without being sent (`closed`);
 *    then a mail that is **no longer worth sending** is noted without being sent (`stale`);
 * 3. **quiet hours**: it waits for the next pass and is not noted (`quiet`);
 * 4. the reply is read now: gone, no longer a recipient of this mail (`guestMailRecipients`), refused by the caller's
 *    own condition (`recheck`), or with no address left (stopped, erased): noted without being sent (`gone`,
 *    `skipped`);
 * 5. the **counters that do not live with the reply**: per address (5 receipts, 3 recovery mails, and 10 mails of any
 *    kind a day across the box) and per event (200 a day). Refused, the mail is neither noted nor sent (`throttled`):
 *    it comes back on the next pass while it is fresh. **A place taken is given back** when a later step refuses;
 * 6. the **guests' budget** (`take(day, 1, { guest: true })`, both ceilings): refused, neither noted nor sent
 *    (`budget`). A caller that sends a group takes its places by batches of ten and says `budget: 'held'`;
 * 7. **claimed before sent**: `claim` answers `true` to one call only, so a sweep that lost the race, or a guest who
 *    stopped since the read, gets nothing (`lost`). The row is `skipped` until the relay accepts the mail, and then
 *    `sent` (`confirmSent`): a refusal leaves it `skipped`, so only mails that left are ever counted;
 * 8. the caller's `beforeSend` runs, then the mail is built from the facts the caller gives and handed to the relay
 *    (a refusal or a throw runs `afterNotSent`). A refusal is counted and logged **by
 *    code**, never the address, the token or a link.
 *
 * Steps 5 and 6 spend a place that a lost race (7) or a refusal (8) does not give back: an over-count of one, accepted,
 * which only ever holds mail back a little sooner. A refusal at step 5 or 6 gives back what the steps before it took. It **never throws**: whatever a store or the mailer throws becomes
 * `failed` (after the claim: the row is settled) or `unclaimed` (before it: the row still waits), logged by code only.
 */

export type GuestDeliveryOutcome =
  | 'noRelay'
  | 'closed'
  | 'stale'
  | 'quiet'
  | 'gone'
  | 'skipped'
  | 'throttled'
  | 'budget'
  | 'lost'
  | 'unclaimed'
  | 'sent'
  | 'refused'
  | 'failed'

export interface GuestMailDeps {
  readonly ledger: GuestMailLedger
  readonly contacts: Pick<GuestContactRepository, 'findByRsvp'>
  readonly rsvps: Pick<GuestRsvpRepository, 'findById'>
  readonly throttle: GuestMailThrottle
  readonly budget: Pick<MailBudget, 'take'>
  readonly mailer: Mailer
  readonly logger: Logger
  /** SHA-256 of a text, as the per-address counters key by it (`SecretTokens.digestOf`); the domain has no crypto. */
  readonly digest: (text: string) => string
  /**
   * Whether this event may be written to for this kind **now**, asked at every send: `GUEST_MAILS` is on, the
   * invitation's `guest_mails` switch is on, the invitation is not cancelled (only `cancelled` and `restored`
   * pass then), the event is not taken down and its client is neither suspended nor closing. Built by the
   * composition root from those facts; a closed gate settles the mail as skipped.
   */
  readonly gate: (eventId: EventId, kind: GuestMailKind) => Promise<boolean>
}

export interface GuestMailInput {
  readonly eventId: EventId
  readonly rsvpId: GuestRsvpId
  readonly kind: GuestMailKind
  /** What makes one mail of its kind unique for this reply: `once`, `eve@2027-05-13`, `freed@2/3` ... */
  readonly key: string
  /** `isFreshGuestMail(...)`, judged by the caller from the trigger and the party's dates. */
  readonly fresh: boolean
  readonly quiet: boolean
  readonly now: Date
  /** `held` when the caller already took this mail's place in the day's budget (a group, by batches of ten). */
  readonly budget?: 'take' | 'held'
  /** The mail's own condition on the reply as it is **now** (for example "still in the way"), beyond its answer. */
  readonly recheck?: (rsvp: GuestRsvp) => boolean
  /**
   * Runs once the mail is claimed, **just before the relay is asked** (G2 arms its recovery links here, so a link that is
   * mailed is always armed). If it throws, or the relay refuses or throws, `afterNotSent` runs.
   */
  readonly beforeSend?: () => Promise<void>
  /** Undoes `beforeSend` when the mail did not leave: the relay refused it, or something threw. */
  readonly afterNotSent?: () => Promise<void>
  /**
   * A queued mail found no longer worth sending is **counted for the host** (`unsentGuestMails`) when it was still wanted
   * (the gate open, an address still there): settled and counted in one transaction (`settleStale`).
   */
  readonly countIfStale?: boolean
  /** Builds the mail from the address and the reply read now: the caller's facts, nothing else. */
  readonly build: (to: EmailAddress, contact: GuestContact, rsvp: GuestRsvp) => OutgoingMail
}

/** The kinds that have a per-address ceiling, and what it is. */
const ADDRESS_CEILINGS: Partial<Record<GuestMailKind, number>> = {
  receipt: RECEIPTS_PER_ADDRESS_PER_DAY,
  recover: RECOVERS_PER_ADDRESS_PER_DAY,
}

/**
 * Settles, as skipped, a mail that is no longer worth sending. With `wanted`, a mail whose event may still be written to
 * (the gate) and whose reply still has an address is **counted** among those that could not leave in time, in the same
 * transaction as its settling: a mail switched off, stopped or erased never counts.
 */
export const settleStale = async (
  deps: Pick<GuestMailDeps, 'ledger' | 'gate' | 'contacts'>,
  mail: Pick<GuestMailInput, 'eventId' | 'rsvpId' | 'kind' | 'key' | 'now'>,
  wanted: boolean,
): Promise<void> => {
  const { eventId, rsvpId, kind, key, now } = mail
  const counted =
    wanted &&
    (await deps.gate(eventId, kind)) &&
    (await deps.contacts.findByRsvp(eventId, rsvpId)) !== null
  await deps.ledger.settleSkipped([{ eventId, rsvpId, kind, key, counted }], now)
}

export const deliverGuestMail = async (
  deps: GuestMailDeps,
  input: GuestMailInput,
): Promise<GuestDeliveryOutcome> => {
  const { eventId, rsvpId, kind, key, now } = input
  let claimed = false
  try {
    if (!deps.mailer.canDeliver) return 'noRelay'
    const settle = (): Promise<boolean> =>
      deps.ledger.note(rsvpId, eventId, kind, key, now, 'skipped')

    if (!(await deps.gate(eventId, kind))) {
      await settle()
      return 'closed'
    }
    if (!input.fresh) {
      if (input.countIfStale === true) await settleStale(deps, input, true)
      else await settle()
      return 'stale'
    }
    if (input.quiet) return 'quiet'

    const rsvp = await deps.rsvps.findById(eventId, rsvpId)
    if (rsvp === null) {
      await settle()
      return 'gone'
    }
    const contact = await deps.contacts.findByRsvp(eventId, rsvpId)
    if (
      contact === null ||
      !guestMailRecipients(kind, rsvp) ||
      (input.recheck !== undefined && !input.recheck(rsvp))
    ) {
      await settle()
      return 'skipped'
    }
    const to = EmailAddress.fromStored(contact.email)
    if (!to.ok) {
      await settle()
      return 'skipped'
    }

    const day = budgetDayOf(now)
    const addressScope = throttleScopeOfAddress(addressKey(contact.email, deps.digest))
    const addressCeiling = ADDRESS_CEILINGS[kind]
    // Every place taken here is given back when a later step refuses the mail: a mail that does not go costs nothing.
    const taken: { scope: string; kind: string }[] = []
    const take = async (scope: string, bucket: string, max: number): Promise<boolean> => {
      if (!(await deps.throttle.take(scope, bucket, day, max))) return false
      taken.push({ scope, kind: bucket })
      return true
    }
    const giveBack = async (): Promise<void> => {
      for (const { scope, kind: bucket } of taken) await deps.throttle.release(scope, bucket, day)
    }
    if (
      (addressCeiling !== undefined && !(await take(addressScope, kind, addressCeiling))) ||
      !(await take(addressScope, 'all', GUEST_MAILS_PER_ADDRESS_PER_DAY)) ||
      !(await take(throttleScopeOfEvent(eventId), 'all', GUEST_MAILS_PER_EVENT_PER_DAY))
    ) {
      await giveBack()
      return 'throttled'
    }
    if (input.budget !== 'held' && !(await deps.budget.take(day, 1, { guest: true }))) {
      await giveBack()
      return 'budget'
    }

    // Claimed first, whatever follows (and whoever else is sweeping), and only while the address is still there.
    // The row says `skipped` until the relay has accepted the mail.
    if (!(await deps.ledger.claim(rsvpId, eventId, kind, key, now))) return 'lost'
    claimed = true

    let result: Awaited<ReturnType<Mailer['send']>>
    try {
      await input.beforeSend?.()
      result = await deps.mailer.send(input.build(to.value, contact, rsvp))
    } catch (error) {
      await input.afterNotSent?.()
      throw error
    }
    if (result.ok) {
      await deps.ledger.confirmSent(rsvpId, kind, key)
      return 'sent'
    }
    await input.afterNotSent?.()
    deps.logger.warn('a guest mail was not sent', { eventId, kind, code: result.error.code })
    return 'refused'
  } catch (error) {
    // A store or the mailer threw: by name only, never its message (it may carry an address or a link).
    deps.logger.error('a guest mail failed', {
      eventId,
      kind,
      error: error instanceof Error ? error.name : 'unknown',
    })
    // Before the claim the row still waits (the sweep tries again); after it, the row is settled.
    return claimed ? 'failed' : 'unclaimed'
  }
}
