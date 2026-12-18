import { servedInviteOf } from '../../../domain/guestInvites/inviteStateOf'
import {
  eveDue,
  eveKey,
  eveHeldKey,
  eveSkippedAfterChange,
  eveWindowEnd,
  startsInTheEvening,
} from '../../../domain/guestMail/guestMailCalendar'
import { guestMail, guestMailBase } from '../../../domain/mail/guestMails'
import { DEFAULT_NOTICE_TIME_ZONE, usableTimeZone } from '../../../domain/notices/quietHours'
import type { UnsentGuestMail } from '../../ports/guestMailLedger'
import { MS_PER_DAY } from '../../../domain/shared/time'
import { groupRecipients, sendGroup } from './groupedGuestMail'
import { guestMailLinks } from './guestReceipts'
import type { PartTally, SweepChangedDeps, SweepFlow, SweepSubject } from './sweepChangedGuestMails'

/**
 * **G5, "C'est demain" / "C'est demain soir"** (spec 45, sections 3.1 and 5), the eve of the party, written to the replies
 * that say `yes` and gave an address.
 *
 * - **When**: the day before the party's reference day (a party before 06:00 belongs to the evening before), from 10:00 to
 *   21:00 in the invitation's zone (`eveDue`, so always inside the quiet hours). The sweep is hourly: up to an hour late.
 * - **Once per reply**: the ledger key is `eve@<reference day>`, so a start moved by an hour owes no second mail; a start
 *   moved to another day gives a new key.
 * - **Last in the day's budget** (the sweep calls it after the queue, G4 and G6), by batches of ten like the others, the
 *   soonest party first (`eventsStartingBetween`).
 * - **Not with a G4 in the way**: while a change of the same event is still to be told (`detailsChangedAt` or a round half
 *   sent), G5 waits and notes nothing (G4 will tell the new hour, and G5 then reads it); and not when a change mail left in
 *   the last 24 hours, a round only partly sent included (`lastChangeMailAt` is set at its first mail).
 * - **Not for a party over**: the candidates start after now, and the window ends hours before the start.
 * - **The gate** (cancelled, taken down, suspended or closing client, switch off, page not served) holds the mail without
 *   noting it. The replies are read again at every send: a reply moved to no, maybe or the waiting list, or one that
 *   stopped the mails, gets nothing.
 * - **Early exit**: a pass finds the replies not yet settled before it reads any address; when all are settled it stops.
 *
 * When the window **has closed**, what is left is settled as `skipped` and only the replies **tried inside the window and
 * held** by the day's budget or a ceiling (they carry the marker `held@<day>`) are **counted** once (`unsentGuestMails`). A
 * reply never tried (the mails were switched on late, the sweep was off, an earlier part spent the budget, the start moved
 * after the window, the reply came after the last pass) is settled **uncounted**, and so is everything when the gate is
 * closed or a G4 was in the way.
 */

/** G5's candidates: the parties that start within this time (the longest eve is a day and a half, plus a margin). */
export const EVE_CANDIDATES_AHEAD_MS = 2 * MS_PER_DAY + 2 * 60 * 60 * 1000

export const sweepEveGuestMail = async (
  deps: SweepChangedDeps,
  { event, invite }: SweepSubject,
  now: Date,
  tally: PartTally,
  flow: SweepFlow,
): Promise<void> => {
  const { startsAt } = invite.content
  if (startsAt === null || servedInviteOf(event, invite) === null) return
  const zone = usableTimeZone(invite.content.timeZone, DEFAULT_NOTICE_TIME_ZONE)
  const due = eveDue(startsAt, zone, now)
  const windowEnd = eveWindowEnd(startsAt, zone)
  if (!due && now.getTime() < windowEnd.getTime()) return
  const key = eveKey(startsAt, zone)
  const recipients = await groupRecipients(deps, event.id, 'eve', undefined, {
    ledger: deps.ledger,
    key,
  })
  // Everyone is settled (or nobody is a recipient): nothing to send, nothing to count, and nothing else asked.
  if (recipients.length === 0) return

  const open = await deps.gate(event.id, 'eve')
  const state = await deps.invites.findChangeState(event.id)
  const lastChangeMailAt = state?.lastChangeMailAt ?? null
  // A change still to be told, or a round half sent: a G4 is in the way of this one.
  const changeInFlight =
    state !== null && (state.detailsChangedAt !== null || state.changeRoundAt !== null)
  if (!due) {
    // The window is over. Only the replies tried inside it and held are counted; the rest is settled without a count.
    const told = changeInFlight || eveSkippedAfterChange(lastChangeMailAt, windowEnd)
    const heldKey = eveHeldKey(startsAt, zone)
    const counted: UnsentGuestMail[] = []
    const uncounted: UnsentGuestMail[] = []
    for (const { rsvp } of recipients) {
      const mail = { rsvpId: rsvp.id, eventId: event.id, kind: 'eve' as const, key }
      if (open && !told && (await deps.ledger.isSettled(rsvp.id, 'eve', heldKey))) {
        counted.push({ ...mail, counted: true })
      } else {
        uncounted.push({ ...mail, counted: false })
      }
    }
    tally.stale += await deps.ledger.settleSkipped(counted, now)
    await deps.ledger.settleSkipped(uncounted, now)
    return
  }

  if (!open || flow.budgetOut || changeInFlight || eveSkippedAfterChange(lastChangeMailAt, now)) {
    return
  }
  const evening = startsInTheEvening(startsAt, zone)
  const result = await sendGroup(deps, {
    eventId: event.id,
    kind: 'eve',
    key,
    recipients,
    now,
    build: (to, contact) =>
      guestMail(to, {
        ...guestMailBase({
          content: invite.content,
          eventName: event.name.value,
          startsAt,
          links: guestMailLinks(deps.publicUrl, invite.token.value, contact.stopToken),
        }),
        kind: 'eve',
        evening,
      }),
  })
  // The marker of a mail the budget or a ceiling held: the closing pass counts those, and only those.
  const heldKey = eveHeldKey(startsAt, zone)
  for (const rsvpId of result.heldRsvps) {
    await deps.ledger.note(rsvpId, event.id, 'eve', heldKey, now, 'skipped')
  }
  tally.sent += result.sent
  tally.unsent += result.refused
  tally.noticed += result.sent + result.refused
  tally.skippedBudget += result.held
  if (result.budgetOut) flow.budgetOut = true
}
