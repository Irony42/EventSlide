import { addressKey } from '../../../domain/guestMail/guestAddress'
import type { GuestMailKind } from '../../../domain/guestMail/guestMailKind'
import {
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
 * 2. a mail that is **no longer worth sending** is noted without being sent (`stale`);
 * 3. **quiet hours**: it waits for the next pass and is not noted (`quiet`);
 * 4. the reply is read now: gone, no longer a recipient of this mail (`guestMailRecipients`), refused by the caller's
 *    own condition (`recheck`), or with no address left (stopped, erased): noted without being sent (`gone`,
 *    `skipped`);
 * 5. the **counters that do not live with the reply**: per address (5 receipts, 3 recovery mails a day across the
 *    box) and per event (200 a day). Refused, the mail is neither noted nor sent (`throttled`): it comes back on the
 *    next pass while it is fresh;
 * 6. the **guests' budget** (`take(day, 1, { guest: true })`, both ceilings): refused, neither noted nor sent
 *    (`budget`). A caller that sends a group takes its places by batches of ten and says `budget: 'held'`;
 * 7. **claimed before sent**: `claim` answers `true` to one call only, so a sweep that lost the race, or a guest who
 *    stopped since the read, gets nothing (`lost`). The row is `skipped` until the relay accepts the mail, and then
 *    `sent` (`confirmSent`): a refusal leaves it `skipped`, so only mails that left are ever counted;
 * 8. the mail is built from the facts the caller gives and handed to the relay. A refusal is counted and logged **by
 *    code**, never the address, the token or a link.
 *
 * Steps 5 and 6 spend a place that a lost race (7) or a refusal (8) does not give back: an over-count of one, accepted,
 * which only ever holds mail back a little sooner. It **never throws**: whatever a store or the mailer throws becomes
 * `failed`, logged by code only.
 */

export type GuestDeliveryOutcome =
  | 'noRelay'
  | 'stale'
  | 'quiet'
  | 'gone'
  | 'skipped'
  | 'throttled'
  | 'budget'
  | 'lost'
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
  /** Builds the mail from the address and the reply read now: the caller's facts, nothing else. */
  readonly build: (to: EmailAddress, contact: GuestContact, rsvp: GuestRsvp) => OutgoingMail
}

/** The kinds that have a per-address ceiling, and what it is. */
const ADDRESS_CEILINGS: Partial<Record<GuestMailKind, number>> = {
  receipt: RECEIPTS_PER_ADDRESS_PER_DAY,
  recover: RECOVERS_PER_ADDRESS_PER_DAY,
}

export const deliverGuestMail = async (
  deps: GuestMailDeps,
  input: GuestMailInput,
): Promise<GuestDeliveryOutcome> => {
  const { eventId, rsvpId, kind, key, now } = input
  try {
    if (!deps.mailer.canDeliver) return 'noRelay'
    const settle = (): Promise<boolean> =>
      deps.ledger.note(rsvpId, eventId, kind, key, now, 'skipped')

    if (!input.fresh) {
      await settle()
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
    const addressCeiling = ADDRESS_CEILINGS[kind]
    if (
      addressCeiling !== undefined &&
      !(await deps.throttle.take(
        throttleScopeOfAddress(addressKey(contact.email, deps.digest)),
        kind,
        day,
        addressCeiling,
      ))
    ) {
      return 'throttled'
    }
    if (
      !(await deps.throttle.take(
        throttleScopeOfEvent(eventId),
        'all',
        day,
        GUEST_MAILS_PER_EVENT_PER_DAY,
      ))
    ) {
      return 'throttled'
    }
    if (input.budget !== 'held' && !(await deps.budget.take(day, 1, { guest: true }))) {
      return 'budget'
    }

    // Claimed first, whatever follows (and whoever else is sweeping), and only while the address is still there.
    // The row says `skipped` until the relay has accepted the mail.
    if (!(await deps.ledger.claim(rsvpId, eventId, kind, key, now))) return 'lost'

    const result = await deps.mailer.send(input.build(to.value, contact, rsvp))
    if (result.ok) {
      await deps.ledger.confirmSent(rsvpId, kind, key)
      return 'sent'
    }
    deps.logger.warn('a guest mail was not sent', { eventId, kind, code: result.error.code })
    return 'refused'
  } catch (error) {
    // A store or the mailer threw: by name only, never its message (it may carry an address or a link).
    deps.logger.error('a guest mail failed', {
      eventId,
      kind,
      error: error instanceof Error ? error.name : 'unknown',
    })
    return 'failed'
  }
}
