import type { Event } from '../../../domain/events/event'
import type { GuestRsvp } from '../../../domain/guestRsvps/rsvp'
import type { GuestInvite } from '../../../domain/guestInvites/guestInvite'
import { addressHeldBack, replyOpensAddress } from '../../../domain/guestInvites/addressReveal'
import { servedInviteOf } from '../../../domain/guestInvites/inviteStateOf'
import { isFreshGuestMail } from '../../../domain/guestMail/guestMailFreshness'
import {
  changedFields,
  toldDetails,
  changeMailDue,
  changeMailKey,
  trackedDetails,
} from '../../../domain/guestMail/trackedDetails'
import { guestMail, guestMailBase, guestMailWhen } from '../../../domain/mail/guestMails'
import {
  DEFAULT_NOTICE_TIME_ZONE,
  inQuietHours,
  usableTimeZone,
} from '../../../domain/notices/quietHours'
import { rsvpStateOf } from '../../../domain/guestRsvps/rsvpWindow'
import type { EventId } from '../../../domain/shared/ids'
import type { GuestInviteRepository } from '../../ports/guestInviteRepository'
import {
  groupRecipients,
  sendGroup,
  type GroupedMailDeps,
  type GroupRecipient,
} from './groupedGuestMail'
import { guestMailLinks } from './guestReceipts'
import type { QueuedMailDeps } from './queuedGuestMail'

/**
 * **G4, "L'invitation a changé"** (spec 45, sections 3.1 and 5), the part of the guests' sweep that tells the guests who
 * answered `yes`, `maybe` or on the waiting list that the day, the hour, the venue's name or the address changed.
 *
 * - The save of the invitation left a trace (`details_changed_at`, the details last mailed): see `saveGuestInvite`. Three
 *   corrections in an hour make **one** mail, sent **two hours after the last**, in the quiet hours' window of the
 *   invitation's zone; at most one a day and **three per event**, beyond which the sent state moves on and the page alone
 *   says it. A change **put back** before the mail left sends nothing.
 * - **Whose**: the replies that are not changed since the change (a guest who answered after it already saw the new
 *   details), re-read at the send, only those that gave an address.
 * - The mail says the new day and hour, the new venue's name through the safe line, and for the address only that it
 *   changed: **no postal address in a mail**.
 * - A change not mailed by the start is no longer news: the sent state moves on, and the guests the budget or a ceiling
 *   kept from being told are counted (`unsentGuestMails`).
 *
 * Nothing is mailed, and the trace is kept, while the gate is closed (cancelled, taken down, suspended or closing client,
 * switch off), the page is not served or it is night in the invitation's zone: it comes back while it is fresh.
 */

export interface SweepChangedDeps extends QueuedMailDeps {
  readonly rsvps: GroupedMailDeps['rsvps']
  readonly contacts: GroupedMailDeps['contacts']
  readonly invites: Pick<
    GuestInviteRepository,
    'findChangeState' | 'completeChange' | 'markChangeRound' | 'findRsvpSettings'
  >
}

export interface PartTally {
  sent: number
  unsent: number
  skippedBudget: number
  stale: number
  noticed: number
}

export interface SweepSubject {
  readonly event: Event
  readonly invite: GuestInvite
}

/** What a part of the sweep tells the rest of it: the day's budget is spent, nothing more is asked of it. */
export interface SweepFlow {
  budgetOut: boolean
}

export const sweepChangedGuestMail = async (
  deps: SweepChangedDeps,
  { event, invite }: SweepSubject,
  now: Date,
  tally: PartTally,
  flow: SweepFlow,
): Promise<void> => {
  const eventId: EventId = event.id
  const state = await deps.invites.findChangeState(eventId)
  const changedAt = state?.detailsChangedAt ?? null
  if (state === null || changedAt === null) return

  const current = trackedDetails(invite.content)
  const fields = changedFields(state.mailedDetails, current)
  // What the guests hold once this change is dealt with: an hour they were told outlives its removal.
  const told = toldDetails(state.mailedDetails, current)
  // Put back to what was mailed (or never mailed): nothing to say, the state moves on.
  if (fields === null) {
    await deps.invites.completeChange(eventId, changedAt, told, 0)
    return
  }
  // A round whose first mail left is continued, not restarted: its guests are told once, it is counted once.
  const decision = changeMailDue(
    changedAt,
    state.changeMailsSent,
    state.lastChangeMailAt,
    now,
    state.changeRoundAt !== null,
  )
  // Past the cap of three: the state moves on, the page alone says it.
  if (decision === 'advance') {
    await deps.invites.completeChange(eventId, changedAt, told, 0)
    return
  }

  const { startsAt } = invite.content
  const roundAt = state.changeRoundAt ?? changedAt
  const key = changeMailKey(roundAt)
  // "Replied after the change" is read from `guest_updated_at` (the guest's own writes: creation, change by their link,
  // household answer), never `updated_at`: a host's edit or a promotion after the change must not hide a guest from the mail.
  const kept = (rsvp: GuestRsvp): boolean => rsvp.guestWordAt <= changedAt
  const open = servedInviteOf(event, invite) !== null && (await deps.gate(eventId, 'changed'))

  // The address is kept back from those who cannot read it on the page (spec 33): a waiting-list reply when the host asked
  // to keep the address for those who come. A reply with nothing to be told, once that line is gone, is not written to.
  const settings = await deps.invites.findRsvpSettings(eventId)
  const held =
    settings !== null &&
    addressHeldBack({
      addressAfterReply: invite.content.addressAfterReply,
      rsvpState: rsvpStateOf(settings, invite, event, now, {
        yesPeople: await deps.rsvps.yesPeople(eventId),
      }),
    })
  const seesAddress = (rsvp: GuestRsvp): boolean => !held || replyOpensAddress(rsvp.answer)
  const movedWhen = fields.includes('startsAt') || fields.includes('startsLocal')
  const hasNews = (rsvp: GuestRsvp): boolean =>
    movedWhen || fields.includes('venueName') || (fields.includes('address') && seesAddress(rsvp))
  const recipientsNow = async (): Promise<readonly GroupRecipient[]> =>
    (await groupRecipients(deps, eventId, 'changed', kept)).filter(({ rsvp }) => hasNews(rsvp))

  // Checked before the wait: a change that is still waiting for its two hours, or for the day's gap, when the party
  // begins is over, not pending for ever.
  if (startsAt === null || !isFreshGuestMail('changed', changedAt, now, startsAt)) {
    // Too late to be news. Those who were not told are counted with the round, once, and the round is over.
    let unsent = 0
    if (open) {
      for (const { rsvp } of await recipientsNow()) {
        if (!(await deps.ledger.isSettled(rsvp.id, 'changed', key))) unsent += 1
      }
    }
    if (await deps.invites.completeChange(eventId, changedAt, told, unsent)) {
      tally.stale += 1
    }
    return
  }

  if (decision === 'none' || decision === 'wait') return
  const zone = usableTimeZone(invite.content.timeZone, DEFAULT_NOTICE_TIME_ZONE)
  if (!open || flow.budgetOut || inQuietHours(now, zone)) return

  const result = await sendGroup(deps, {
    eventId,
    kind: 'changed',
    key,
    recipients: await recipientsNow(),
    now,
    recheck: (rsvp) => kept(rsvp) && hasNews(rsvp),
    build: (to, contact, rsvp) => {
      const base = guestMailBase({
        content: invite.content,
        eventName: event.name.value,
        startsAt,
        links: guestMailLinks(deps.publicUrl, invite.token.value, contact.stopToken),
      })
      return guestMail(to, {
        ...base,
        kind: 'changed',
        newWhen: movedWhen
          ? guestMailWhen(
              startsAt,
              invite.content.timeZone,
              invite.content.language,
              invite.content.startTimeKnown,
            )
          : null,
        venueChanged: fields.includes('venueName'),
        venueRemoved: fields.includes('venueName') && invite.content.venueName === null,
        addressChanged: fields.includes('address') && seesAddress(rsvp),
        addressRemoved:
          fields.includes('address') && invite.content.address === null && seesAddress(rsvp),
      })
    },
  })

  tally.sent += result.sent
  tally.unsent += result.refused
  tally.noticed += result.sent + result.refused
  tally.skippedBudget += result.held
  if (result.budgetOut) flow.budgetOut = true
  // The first mail of a round counts as the round's change mail (the day's gap, the cap of three), even when some guests
  // are still held back: a new save while the round is half sent continues it instead of beginning another.
  if (result.anySent && state.changeRoundAt === null) {
    await deps.invites.markChangeRound(eventId, roundAt, now)
  }
  // Everyone is dealt with: the round is over. What was held waits for the next pass, while the change is fresh.
  if (result.held === 0) {
    await deps.invites.completeChange(eventId, changedAt, told, 0)
  }
}
