import type { InviteSchedule } from '../guestInvites/inviteStateOf'
import type { RsvpSettings } from '../guestRsvps/rsvpSettings'
import type { RsvpState } from '../guestRsvps/rsvpWindow'
import { addLocalDays, localDayOf, localHourOf } from '../shared/localDay'
import { RSVP_DEADLINE_NOTICE_DAYS } from '../notices/rsvpCalendarNotices'

/** A party that starts before this hour counts as the evening before's: the night of the day before. */
export const EVE_NIGHT_ENDS_AT_HOUR = 6

/** G5 leaves from this hour (inclusive) ... */
export const EVE_FROM_HOUR = 10

/** ... to this one (exclusive): 21:00 is already night. */
export const EVE_UNTIL_HOUR = 21

/** From this hour, "tomorrow" is "tomorrow evening". */
const EVENING_FROM_HOUR = 17

/**
 * The local day a party "belongs to" (spec 45, G5): the day it starts, **minus one when it starts before 06:00**, so
 * that a party at 00:30 is the previous evening's.
 */
export const eveReferenceDay = (startsAt: Date, timeZone: string): string => {
  const day = localDayOf(startsAt, timeZone)
  return localHourOf(startsAt, timeZone) < EVE_NIGHT_ENDS_AT_HOUR ? addLocalDays(day, -1) : day
}

/** G5's key: one per reference day, so a start moved by an hour owes no second mail. */
export const eveKey = (startsAt: Date, timeZone: string): string =>
  `eve@${eveReferenceDay(startsAt, timeZone)}`

/**
 * Whether it is G5's time: **the day before the reference day, from 10:00 to 21:00** where the party is (daylight saving
 * included, the zone reads the wall clock). The sweep is hourly: it may be up to an hour late.
 */
export const eveDue = (startsAt: Date, timeZone: string, now: Date): boolean => {
  if (localDayOf(now, timeZone) !== addLocalDays(eveReferenceDay(startsAt, timeZone), -1)) {
    return false
  }
  const hour = localHourOf(now, timeZone)
  return hour >= EVE_FROM_HOUR && hour < EVE_UNTIL_HOUR
}

/** "C'est demain soir" rather than "C'est demain": the party starts at 17:00 or later. */
export const startsInTheEvening = (startsAt: Date, timeZone: string): boolean =>
  localHourOf(startsAt, timeZone) >= EVENING_FROM_HOUR

/**
 * G6's ledger key: **the rule of R3 (`rsvpDeadlineNotice`) without the condition on households**, the deadline day the
 * host typed, or `null`. Due from three days before the deadline while the replies are open.
 */
export const maybeNudgeDue = (
  settings: RsvpSettings,
  schedule: InviteSchedule,
  state: RsvpState,
  now: Date,
): string | null => {
  const deadline = settings.deadline
  if (deadline === null || state !== 'open') return null
  const today = localDayOf(now, schedule.timeZone)
  return today >= addLocalDays(deadline, -RSVP_DEADLINE_NOTICE_DAYS) ? deadline : null
}
