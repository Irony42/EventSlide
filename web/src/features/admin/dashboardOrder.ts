import type { EventStatus, EventSummaryDto } from '../../lib/api/dto'

/**
 * The order of the host's list (spec 54, 5.3), applied at display: the evening under way first, then what is
 * being prepared (nearest date first, no date last), then what is over (most recent first). Archived events are
 * set apart, to be folded. Ties keep the order the server sent.
 */
export const dashboardOrder = (
  events: readonly EventSummaryDto[],
): {
  readonly current: readonly EventSummaryDto[]
  readonly archived: readonly EventSummaryDto[]
} => {
  const of = (status: EventStatus) => events.filter((event) => event.status === status)
  return {
    current: [
      ...of('live'),
      ...of('draft').sort((a, b) => timeOf(a, Infinity) - timeOf(b, Infinity) || 0),
      ...of('closed').sort((a, b) => endedOf(b) - endedOf(a)),
    ],
    archived: of('archived').sort((a, b) => endedOf(b) - endedOf(a)),
  }
}

const timeOf = (event: EventSummaryDto, none: number): number =>
  event.startsAt === undefined ? none : Date.parse(event.startsAt)

/** When a finished evening happened: its date, else the day the event was made. */
const endedOf = (event: EventSummaryDto): number => timeOf(event, Date.parse(event.createdAt))
