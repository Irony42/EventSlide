import { servedInviteOf } from '../../../domain/guestInvites/inviteStateOf'
import {
  eveDue,
  eveKey,
  eveSkippedAfterChange,
  eveWindowEnd,
  startsInTheEvening,
} from '../../../domain/guestMail/guestMailCalendar'
import { guestMail, guestMailBase } from '../../../domain/mail/guestMails'
import { DEFAULT_NOTICE_TIME_ZONE, usableTimeZone } from '../../../domain/notices/quietHours'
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
 * - **Last in the day's budget** (the sweep calls it after the queue, G4 and G6), by batches of ten like the others.
 * - **Not after a G4**: a change mail that left in the last 24 hours has just told the new hour, G5 keeps quiet.
 * - **Not for a party over**: the candidates start after now, and a mail is never worth sending from two hours before
 *   the start (`eve` in `guestMailFreshUntil`, which the window of 10:00 to 21:00 the day before always respects).
 * - **The gate** (cancelled, taken down, suspended or closing client, switch off, page not served) holds the mail without
 *   noting it. The replies are read again at every send: a reply moved to no, maybe or the waiting list, or one that
 *   stopped the mails, gets nothing.
 *
 * When the window **has closed**, the replies that were there and that the day's limit or a ceiling kept from being
 * written to are noted as skipped and **counted** once (`unsentGuestMails`): the host's page says how many.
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
  if (!(await deps.gate(event.id, 'eve'))) return
  const lastChangeMailAt = (await deps.invites.findChangeState(event.id))?.lastChangeMailAt ?? null
  const key = eveKey(startsAt, zone)

  if (!due) {
    // The window is over. What it kept from leaving is counted, unless a G4 had told the new hour in the meantime.
    if (eveSkippedAfterChange(lastChangeMailAt, windowEnd)) return
    const missed = await groupRecipients(
      deps,
      event.id,
      'eve',
      (rsvp) => rsvp.updatedAt.getTime() < windowEnd.getTime(),
    )
    let unsent = 0
    for (const { rsvp } of missed) {
      if (await deps.ledger.note(rsvp.id, event.id, 'eve', key, now, 'skipped')) unsent += 1
    }
    await deps.invites.addUnsentGuestMails(event.id, unsent)
    tally.stale += unsent
    return
  }

  if (flow.budgetOut || eveSkippedAfterChange(lastChangeMailAt, now)) return
  const evening = startsInTheEvening(startsAt, zone)
  const result = await sendGroup(deps, {
    eventId: event.id,
    kind: 'eve',
    key,
    recipients: await groupRecipients(deps, event.id, 'eve'),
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
  tally.sent += result.sent
  tally.unsent += result.refused
  tally.noticed += result.sent + result.refused
  tally.skippedBudget += result.held
  if (result.budgetOut) flow.budgetOut = true
}
