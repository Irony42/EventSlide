import type { EventStatus, EventSummaryDto } from '../../lib/api/dto'

/**
 * The order of the host's list (spec 54, 5.3), applied at display: the evening under way first, then what is
 * being prepared (nearest date first, then the drafts whose day is behind, no date last), then what is over (most
 * recent first). Archived events are set apart, to be folded. Ties keep the order the server sent. The date is the
 * one the card shows: the start, else the automatic opening.
 */
export const dashboardOrder = (
  events: readonly EventSummaryDto[],
  now: number = Date.now(),
): {
  readonly current: readonly EventSummaryDto[]
  readonly archived: readonly EventSummaryDto[]
} => {
  const of = (status: EventStatus) => events.filter((event) => event.status === status)
  return {
    current: [
      ...of('live'),
      ...of('draft').sort(byNearest(new Date(now).setHours(0, 0, 0, 0))),
      ...of('closed').sort((a, b) => endedOf(b) - endedOf(a)),
    ],
    archived: of('archived').sort((a, b) => endedOf(b) - endedOf(a)),
  }
}

const timeOf = (event: EventSummaryDto, none: number): number => {
  const shown = event.startsAt ?? event.scheduledOpenAt
  return shown === undefined ? none : Date.parse(shown)
}

/** Today and later first, soonest first; then the days behind, latest first; then no date. */
const byNearest =
  (today: number) =>
  (a: EventSummaryDto, b: EventSummaryDto): number => {
    const rank = (time: number): number => (time === Infinity ? 2 : time < today ? 1 : 0)
    const x = timeOf(a, Infinity)
    const y = timeOf(b, Infinity)
    if (rank(x) !== rank(y)) return rank(x) - rank(y)
    if (rank(x) === 2) return 0
    return rank(x) === 1 ? y - x : x - y
  }

/** When a finished evening happened: its date, else the day the event was made. */
const endedOf = (event: EventSummaryDto): number => timeOf(event, Date.parse(event.createdAt))
