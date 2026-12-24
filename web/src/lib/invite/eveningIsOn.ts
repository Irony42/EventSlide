import type { InviteWhen } from './inviteTexts'

/** The calendar day of an instant in a zone, `2026-12-06`: `en-CA` writes it that way. */
const dayIn = (at: number, timeZone: string): string =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(at))

/**
 * Whether the evening is on at `nowMs`, for the invitation's « La soirée a commencé » badge: from its start
 * until its end, or, with no end, until the end of that day in the event's own zone (not the reader's).
 * With no hour known (spec 54) `startsAt` only names a day, and the evening is on all of that day.
 * Before the start and after the end: no. An instant that cannot be read: no.
 *
 * Pure: the page passes the instant it was read at.
 */
export const eveningIsOn = (when: InviteWhen, nowMs: number): boolean => {
  const start = Date.parse(when.startsAt)
  if (Number.isNaN(start) || (when.startTimeKnown && nowMs < start)) return false
  if (when.endsAt !== null) {
    const end = Date.parse(when.endsAt)
    return !Number.isNaN(end) && nowMs < end
  }
  try {
    return dayIn(nowMs, when.timeZone) === dayIn(start, when.timeZone)
  } catch {
    return false
  }
}

/**
 * Whether the party's hour has come, after which a wall its host has not opened is said to be closed
 * rather than announced for « the evening ». With no hour known (spec 54) it comes only once the day
 * is over, in the event's own zone: noon, which the date is stored at, is nobody's hour.
 */
export const eveningHasCome = (when: InviteWhen, nowMs: number): boolean => {
  const start = Date.parse(when.startsAt)
  if (when.startTimeKnown) return start <= nowMs
  if (Number.isNaN(start)) return false
  try {
    return dayIn(nowMs, when.timeZone) > dayIn(start, when.timeZone)
  } catch {
    return false
  }
}
