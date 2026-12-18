import { GUEST_MAIL_BATCH_SIZE } from '../../../domain/guestMail/guestMailLimits'
import type { GuestMailKind } from '../../../domain/guestMail/guestMailKind'
import { guestMailRecipients } from '../../../domain/guestMail/guestMailRecipients'
import type { GuestRsvp } from '../../../domain/guestRsvps/rsvp'
import type { OutgoingMail } from '../../../domain/mail/outgoingMail'
import { budgetDayOf } from '../../../domain/notices/mailPreferences'
import type { EventId, GuestRsvpId } from '../../../domain/shared/ids'
import type { EmailAddress } from '../../../domain/users/emailAddress'
import type { GuestContact, GuestContactRepository } from '../../ports/guestContactRepository'
import type { GuestMailLedger } from '../../ports/guestMailLedger'
import type { GuestRsvpRepository } from '../../ports/guestRsvpRepository'
import { deliverGuestMail, type GuestMailDeps } from './deliverGuestMail'

/**
 * **A mail sent to a group of replies** (G4 and G6 now, G5, G7 and G8 later; spec 45, section 5): the replies the kind is
 * written to, the guests' budget taken **by batches of ten**, each mail through `deliverGuestMail`. A guest already dealt
 * with (the ledger says the mail was settled one way or the other) is not asked about again: the sweep that comes back for
 * what the budget held goes through the same list and pays for nobody twice.
 */

export interface GroupedMailDeps extends GuestMailDeps {
  readonly rsvps: Pick<GuestRsvpRepository, 'findById' | 'listByEvent' | 'yesPeople'>
  readonly contacts: Pick<GuestContactRepository, 'findByRsvp' | 'findByRsvps'>
}

/** A reply of the event the mail is for, with the address it gave. */
export interface GroupRecipient {
  readonly rsvp: GuestRsvp
  readonly contact: GuestContact
}

/**
 * The replies of the event that `kind` is written to **and that gave an address**, oldest first. `also` is the mail's
 * own condition (for example "not changed since"), checked again at the send.
 */
export const groupRecipients = async (
  deps: Pick<GroupedMailDeps, 'rsvps' | 'contacts'>,
  eventId: EventId,
  kind: GuestMailKind,
  also: (rsvp: GuestRsvp) => boolean = () => true,
  /** With a ledger and a key: the replies already **settled** under that key are left out, before any address is read. */
  unsettled?: { readonly ledger: Pick<GuestMailLedger, 'isSettled'>; readonly key: string },
): Promise<readonly GroupRecipient[]> => {
  let replies = (await deps.rsvps.listByEvent(eventId)).filter(
    (rsvp) => guestMailRecipients(kind, rsvp) && also(rsvp),
  )
  if (unsettled !== undefined) {
    const open: GuestRsvp[] = []
    for (const rsvp of replies) {
      if (!(await unsettled.ledger.isSettled(rsvp.id, kind, unsettled.key))) open.push(rsvp)
    }
    replies = open
  }
  if (replies.length === 0) return []
  const contacts = await deps.contacts.findByRsvps(
    eventId,
    replies.map((rsvp) => rsvp.id),
  )
  return replies.flatMap((rsvp) => {
    const contact = contacts.get(rsvp.id)
    return contact === undefined ? [] : [{ rsvp, contact }]
  })
}

export interface GroupSend {
  readonly eventId: EventId
  readonly kind: GuestMailKind
  readonly key: string
  readonly recipients: readonly GroupRecipient[]
  readonly now: Date
  /** The mail's own condition on a reply as it is when the mail is about to leave. */
  readonly recheck?: (rsvp: GuestRsvp) => boolean
  readonly build: (to: EmailAddress, contact: GuestContact, rsvp: GuestRsvp) => OutgoingMail
  /**
   * The caller has already left out the replies settled under this key (one batch read, `settledRsvps`): the group asks
   * the ledger nothing per reply before the claim, and `anySent` then only says what this pass sent.
   */
  readonly noneSettled?: boolean
}

export interface GroupResult {
  /** Messages the relay accepted in this pass. */
  readonly sent: number
  /** Messages the relay refused, or that failed after the claim: settled, not retried. */
  readonly refused: number
  /** Mails held back (budget, a ceiling, a store that failed before the claim): the next pass tries them again. */
  readonly held: number
  /** The day's budget is spent: the caller sends nothing more in this pass. */
  readonly budgetOut: boolean
  /** Whether any mail of this group has left, in this pass or in an earlier one. */
  readonly anySent: boolean
  /** The replies whose mail this pass **tried and the budget or a ceiling held** (not those it never reached). */
  readonly heldRsvps: readonly GuestRsvpId[]
  /** The replies whose mail the relay refused or that failed after the claim: settled, never retried. */
  readonly refusedRsvps: readonly GuestRsvpId[]
}

export const sendGroup = async (deps: GroupedMailDeps, group: GroupSend): Promise<GroupResult> => {
  const { eventId, kind, key, now } = group
  const day = budgetDayOf(now)
  let sent = 0
  let refused = 0
  let held = 0
  let anySent = false
  let budgetOut = false
  const heldRsvps: GuestRsvpId[] = []
  const refusedRsvps: GuestRsvpId[] = []

  const waiting: GroupRecipient[] = []
  for (const recipient of group.recipients) {
    if (group.noneSettled === true) {
      waiting.push(recipient)
    } else if (await deps.ledger.isSettled(recipient.rsvp.id, kind, key)) {
      if (await deps.ledger.hasSent(recipient.rsvp.id, kind, key)) anySent = true
    } else {
      waiting.push(recipient)
    }
  }

  for (let from = 0; from < waiting.length && !budgetOut; from += GUEST_MAIL_BATCH_SIZE) {
    const batch = waiting.slice(from, from + GUEST_MAIL_BATCH_SIZE)
    // Ten places at once when they fit; otherwise one by one, so what fits goes and the rest waits.
    const placesTaken = await deps.budget.take(day, batch.length, { guest: true })
    for (const [index, { rsvp }] of batch.entries()) {
      const outcome = await deliverGuestMail(deps, {
        eventId,
        rsvpId: rsvp.id,
        kind,
        key,
        fresh: true,
        quiet: false,
        now,
        budget: placesTaken ? 'held' : 'take',
        ...(group.recheck === undefined ? {} : { recheck: group.recheck }),
        build: group.build,
      })
      if (outcome === 'sent') {
        sent += 1
        anySent = true
      } else if (outcome === 'refused' || outcome === 'failed') {
        refused += 1
        refusedRsvps.push(rsvp.id)
      } else if (outcome === 'budget') {
        // The day's budget is the box's: this mail and every one behind it wait.
        held += waiting.length - (from + index)
        heldRsvps.push(...waiting.slice(from + index).map((w) => w.rsvp.id))
        budgetOut = true
        break
      } else if (outcome === 'throttled' || outcome === 'unclaimed') {
        held += 1
        heldRsvps.push(rsvp.id)
      }
      // gone, skipped, lost, closed, stale: settled by `deliverGuestMail`, nothing to send.
    }
  }
  return { sent, refused, held, budgetOut, anySent, heldRsvps, refusedRsvps }
}
