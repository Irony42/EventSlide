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
 * Before the start and after the end: no. An hour that cannot be read: no.
 *
 * Pure: the page passes the instant it was read at.
 */
export const eveningIsOn = (when: InviteWhen, nowMs: number): boolean => {
  const start = Date.parse(when.startsAt)
  if (Number.isNaN(start) || nowMs < start) return false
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
