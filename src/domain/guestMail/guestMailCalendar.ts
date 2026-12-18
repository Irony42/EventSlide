import type { InviteSchedule } from '../guestInvites/inviteStateOf'
import type { RsvpSettings } from '../guestRsvps/rsvpSettings'
import type { RsvpState } from '../guestRsvps/rsvpWindow'
import { addLocalDays, localDayOf, localHourOf, startOfLocalDay } from '../shared/localDay'
import { MS_PER_DAY } from '../shared/time'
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
 * The ledger key of the **marker** a held G5 leaves: "this reply's eve mail was tried inside the window and the day's
 * budget or a ceiling held it". The closing pass counts for the host only the replies that carry it (a mail nobody
 * tried to send could not "not leave in time").
 */
export const eveHeldKey = (startsAt: Date, timeZone: string): string =>
  `held@${eveReferenceDay(startsAt, timeZone)}`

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

/** G5 is not sent when a G4 left in the last 24 hours: the new hour has just been told. */
export const EVE_AFTER_CHANGE_MAIL_MS = MS_PER_DAY

/**
 * The instant G5's window **closes** (21:00 on the day before the reference day, where the party is): what has not left by
 * then was held back (the day's budget, a ceiling) and is counted for the host. The wall clock is read, so a day that
 * gains or loses an hour (daylight saving) still closes at 21:00.
 */
export const eveWindowEnd = (startsAt: Date, timeZone: string): Date => {
  const day = addLocalDays(eveReferenceDay(startsAt, timeZone), -1)
  const guess = startOfLocalDay(day, timeZone).getTime() + EVE_UNTIL_HOUR * 60 * 60 * 1000
  const hour = localHourOf(new Date(guess), timeZone)
  return new Date(guess + (EVE_UNTIL_HOUR - hour) * 60 * 60 * 1000)
}

/** Whether a G4 left in the 24 hours before `now`: G5 then keeps quiet (the page says the rest). */
export const eveSkippedAfterChange = (lastChangeMailAt: Date | null, now: Date): boolean =>
  lastChangeMailAt !== null && now.getTime() - lastChangeMailAt.getTime() < EVE_AFTER_CHANGE_MAIL_MS

/**
 * "C'est demain soir" rather than "C'est demain": the party starts at 17:00 or later, or in the small hours (before 06:00:
 * it is the night of the reference day, whose eve is this one).
 */
export const startsInTheEvening = (startsAt: Date, timeZone: string): boolean => {
  const hour = localHourOf(startsAt, timeZone)
  return hour >= EVENING_FROM_HOUR || hour < EVE_NIGHT_ENDS_AT_HOUR
}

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
