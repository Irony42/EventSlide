import { servedInviteOf, scheduleOf } from '../../../domain/guestInvites/inviteStateOf'
import { MAYBE_NUDGE_KEY } from '../../../domain/guestMail/trackedDetails'
import { maybeNudgeDue } from '../../../domain/guestMail/guestMailCalendar'
import { rsvpClosesAt, rsvpStateOf } from '../../../domain/guestRsvps/rsvpWindow'
import { guestMail, guestMailBase, guestMailDay } from '../../../domain/mail/guestMails'
import {
  DEFAULT_NOTICE_TIME_ZONE,
  inQuietHours,
  usableTimeZone,
} from '../../../domain/notices/quietHours'
import { groupRecipients, sendGroup } from './groupedGuestMail'
import { guestMailLinks } from './guestReceipts'
import type { SweepChangedDeps, PartTally, SweepFlow, SweepSubject } from './sweepChangedGuestMails'

/**
 * **G6, "Pouvez-vous confirmer avant le <date> ?"** (spec 45, section 3.1), the nudge to the replies that say `maybe`:
 * from **three days before the deadline** while the replies are open (the rule of R3, without its condition on
 * households), **once per reply** (the ledger key is fixed), worth sending until the replies stop.
 *
 * After the deadline, a maybe that the day's limit or a ceiling kept from being nudged is **counted** once
 * (`unsentGuestMails`) and settled, so the host's page says how many mails could not leave.
 */

export type SweepMaybeDeps = SweepChangedDeps

export const sweepMaybeGuestMail = async (
  deps: SweepMaybeDeps,
  { event, invite }: SweepSubject,
  now: Date,
  tally: PartTally,
  flow: SweepFlow,
): Promise<void> => {
  const settings = await deps.invites.findRsvpSettings(event.id)
  const schedule = scheduleOf(invite)
  if (settings === null || schedule === null || !settings.enabled) return
  if (servedInviteOf(event, invite) === null) return
  const closesAt = rsvpClosesAt(settings, schedule)
  const open = await deps.gate(event.id, 'maybeNudge')

  if (now.getTime() >= closesAt.getTime()) {
    // The replies stopped on their own at the deadline: whoever was not nudged now never will be. Only the nudges that
    // were due are counted: not when the replies were full at the deadline, nor off, nor closed by hand, nor with the
    // gate closed, nor a reply that came after the deadline (nobody could have been nudged).
    if (!open || settings.deadline === null || settings.closedAt !== null) return
    const stateAtDeadline = rsvpStateOf(settings, invite, event, new Date(closesAt.getTime() - 1), {
      yesPeople: await deps.rsvps.yesPeople(event.id),
    })
    if (stateAtDeadline !== 'open') return
    const missed = (await groupRecipients(deps, event.id, 'maybeNudge')).filter(
      ({ rsvp }) => rsvp.createdAt.getTime() < closesAt.getTime(),
    )
    // One transaction: the nudges are settled and counted together, so a crash loses nor doubles the count.
    tally.stale += await deps.ledger.settleSkipped(
      missed.map(({ rsvp }) => ({
        rsvpId: rsvp.id,
        eventId: event.id,
        kind: 'maybeNudge' as const,
        key: MAYBE_NUDGE_KEY,
        counted: true,
      })),
      now,
    )
    return
  }

  const state = rsvpStateOf(settings, invite, event, now, {
    yesPeople: await deps.rsvps.yesPeople(event.id),
  })
  const deadline = maybeNudgeDue(settings, schedule, state, now)
  if (deadline === null || !open || flow.budgetOut) return
  if (inQuietHours(now, usableTimeZone(schedule.timeZone, DEFAULT_NOTICE_TIME_ZONE))) return

  const result = await sendGroup(deps, {
    eventId: event.id,
    kind: 'maybeNudge',
    key: MAYBE_NUDGE_KEY,
    recipients: await groupRecipients(deps, event.id, 'maybeNudge'),
    now,
    build: (to, contact) =>
      guestMail(to, {
        ...guestMailBase({
          content: invite.content,
          eventName: event.name.value,
          startsAt: schedule.startsAt,
          links: guestMailLinks(deps.publicUrl, invite.token.value, contact.stopToken),
        }),
        kind: 'maybeNudge',
        deadline: guestMailDay(deadline, invite.content.language),
      }),
  })
  tally.sent += result.sent
  tally.unsent += result.refused
  tally.noticed += result.sent + result.refused
  tally.skippedBudget += result.held
  if (result.budgetOut) flow.budgetOut = true
}
