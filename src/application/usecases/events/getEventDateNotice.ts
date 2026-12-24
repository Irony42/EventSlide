import { parseEveningDate } from '../../../domain/events/eveningDate'
import { isFreshGuestMail } from '../../../domain/guestMail/guestMailFreshness'
import {
  CHANGE_MAIL_DELAY_MS,
  CHANGE_MAIL_MIN_GAP_MS,
  CHANGE_MAILS_PER_EVENT,
} from '../../../domain/guestMail/guestMailLimits'
import {
  changedFields,
  trackDetailsChange,
  trackedDetails,
} from '../../../domain/guestMail/trackedDetails'
import {
  DEFAULT_NOTICE_TIME_ZONE,
  inQuietHours,
  usableTimeZone,
} from '../../../domain/notices/quietHours'
import type { DomainError } from '../../../domain/shared/errors'
import type { EventId, UserId } from '../../../domain/shared/ids'
import { ok, type Result } from '../../../domain/shared/result'
import type { Clock } from '../../ports/clock'
import type { EventRepository } from '../../ports/eventRepository'
import type { GuestContactRepository } from '../../ports/guestContactRepository'
import type { GuestInviteRepository } from '../../ports/guestInviteRepository'
import type { GuestRsvpRepository } from '../../ports/guestRsvpRepository'
import type { Mailer } from '../../ports/mailer'
import type { MembershipRepository } from '../../ports/userRepository'
import type { GuestMailDeps } from '../guestMail/deliverGuestMail'
import { openGuestInvite } from '../guestInvites/guestInviteAccess'
import { groupRecipients } from '../guestMail/groupedGuestMail'

/**
 * **What saving this date would mail** (spec 54), told to the host before they save: how many guests who
 * replied with an address receive "L'invitation a changé" and from when, or why nobody does. A number, never
 * an address.
 *
 * It is judged as the save and the sweep will judge it: against what the guests were last told (a date put back
 * says nothing, a change still pending stays pending), with the two hours after the last change, the one mail a
 * day, the three per event, the quiet hours, and nothing once the evening has begun.
 */

export type NoNoticeReason =
  | 'needsDate'
  | 'noRelay'
  | 'inviteOff'
  | 'cancelled'
  | 'mailsOff'
  | 'unchanged'
  | 'noAddress'
  | 'capReached'
  /** The new start is already behind us. */
  | 'past'
  /** It is ahead, but closer than the mail could leave. */
  | 'tooClose'

export interface EventDateNotice {
  readonly willMail: number
  /** `null` exactly when `willMail` is above 0. */
  readonly reason: NoNoticeReason | null
  /** When the mail leaves, if later than the usual two hours after the save; `null` otherwise. */
  readonly sendsAt: Date | null
}

export interface GetEventDateNoticeDeps {
  readonly events: EventRepository
  readonly memberships: MembershipRepository
  readonly invites: Pick<GuestInviteRepository, 'findByEvent' | 'findChangeState'>
  readonly rsvps: Pick<GuestRsvpRepository, 'findById' | 'listByEvent' | 'yesPeople'>
  readonly contacts: Pick<GuestContactRepository, 'findByRsvp' | 'findByRsvps'>
  readonly mailer: Pick<Mailer, 'canDeliver'>
  readonly gate: GuestMailDeps['gate']
  readonly clock: Clock
}

export type GetEventDateNotice = (input: {
  readonly eventId: EventId
  readonly actorId: UserId
  /** The date about to be saved, as `setEventDate` takes it (the end tells nobody anything). */
  readonly startsAt: string | null
  readonly startTimeKnown: boolean
  readonly timeZone: string | null
}) => Promise<Result<EventDateNotice, DomainError>>

const QUARTER_HOUR_MS = 15 * 60 * 1000

/** `from`, or the first quarter hour after it that is not the night in `zone`. */
const afterTheNight = (from: number, zone: string): number => {
  let at = from
  while (inQuietHours(new Date(at), zone)) {
    at = (Math.floor(at / QUARTER_HOUR_MS) + 1) * QUARTER_HOUR_MS
  }
  return at
}

export const makeGetEventDateNotice =
  ({
    events,
    memberships,
    invites,
    rsvps,
    contacts,
    mailer,
    gate,
    clock,
  }: GetEventDateNoticeDeps): GetEventDateNotice =>
  async ({ eventId, actorId, startsAt, startTimeKnown, timeZone }) => {
    const opened = await openGuestInvite({ events, memberships }, eventId, actorId, 'read')
    if (!opened.ok) return opened
    const date = parseEveningDate({ startsAt, startTimeKnown, timeZone, endsAt: null })
    if (!date.ok) return date
    const nobody = (reason: NoNoticeReason) => ok({ willMail: 0, reason, sendsAt: null })

    const invite = await invites.findByEvent(eventId)
    // The save would be refused: said before the press.
    if (invite?.enabled === true && date.value.startsAt === null) return nobody('needsDate')
    if (!mailer.canDeliver) return nobody('noRelay')
    if (invite === null || !invite.enabled) return nobody('inviteOff')
    if (invite.cancelledAt !== null) return nobody('cancelled')
    if (!(await gate(eventId, 'changed'))) return nobody('mailsOff')

    const now = clock.now()
    const state = await invites.findChangeState(eventId)
    const before = trackedDetails(invite.content)
    const after = trackedDetails({ ...invite.content, ...date.value })
    // What the save would leave behind: the trace `setEventDate` writes.
    const tracking = trackDetailsChange({
      mailed: state?.mailedDetails ?? null,
      before,
      after,
      changedAt: state?.detailsChangedAt ?? null,
      now,
    })
    const start = date.value.startsAt
    if (
      start === null ||
      tracking.changedAt === null ||
      changedFields(tracking.mailed, after) === null
    ) {
      return nobody('unchanged')
    }
    const count = (await groupRecipients({ rsvps, contacts }, eventId, 'changed')).length
    if (count === 0) return nobody('noAddress')

    // A round already half sent is finished whatever the count and without the day's gap.
    const continuing = state !== null && state.changeRoundAt !== null
    if (!continuing && state !== null && state.changeMailsSent >= CHANGE_MAILS_PER_EVENT) {
      return nobody('capReached')
    }
    if (start.getTime() <= now.getTime()) return nobody('past')
    const lastSentAt = continuing ? null : (state?.lastChangeMailAt ?? null)
    const due = Math.max(
      tracking.changedAt.getTime() + CHANGE_MAIL_DELAY_MS,
      lastSentAt === null ? 0 : lastSentAt.getTime() + CHANGE_MAIL_MIN_GAP_MS,
      now.getTime(),
    )
    const leaves = afterTheNight(due, usableTimeZone(date.value.timeZone, DEFAULT_NOTICE_TIME_ZONE))
    if (!isFreshGuestMail('changed', tracking.changedAt, new Date(leaves), start)) {
      return nobody('tooClose')
    }
    const usual = now.getTime() + CHANGE_MAIL_DELAY_MS
    return ok({
      willMail: count,
      reason: null,
      sendsAt: leaves === usual ? null : new Date(leaves),
    })
  }
