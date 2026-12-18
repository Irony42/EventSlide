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
import type { GuestInviteRepository } from '../../ports/guestInviteRepository'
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

export interface SweepMaybeDeps extends SweepChangedDeps {
  readonly invites: SweepChangedDeps['invites'] & Pick<GuestInviteRepository, 'findRsvpSettings'>
}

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
    // The replies stopped on their own at the deadline: whoever was not nudged now never will be.
    if (!open || settings.deadline === null || settings.closedAt !== null) return
    const missed = await groupRecipients(deps, event.id, 'maybeNudge')
    let unsent = 0
    for (const { rsvp } of missed) {
      if (
        await deps.ledger.note(rsvp.id, event.id, 'maybeNudge', MAYBE_NUDGE_KEY, now, 'skipped')
      ) {
        unsent += 1
      }
    }
    await deps.invites.addUnsentGuestMails(event.id, unsent)
    tally.stale += unsent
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
