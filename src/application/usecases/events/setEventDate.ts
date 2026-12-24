import { parseEveningDate, sameEveningDate } from '../../../domain/events/eveningDate'
import { AuditEntry } from '../../../domain/audit/auditEntry'
import type { Event } from '../../../domain/events/event'
import { trackDetailsChange, trackedDetails } from '../../../domain/guestMail/trackedDetails'
import { DomainError } from '../../../domain/shared/errors'
import type { EventId, UserId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { AuditRecorder } from '../../ports/auditLog'
import type { Clock } from '../../ports/clock'
import type { EventBus } from '../../ports/eventBus'
import type { EventRepository } from '../../ports/eventRepository'
import type { GuestInviteRepository } from '../../ports/guestInviteRepository'
import type { MembershipRepository } from '../../ports/userRepository'
import { requireEventRole, requireWritable } from '../shared/eventRole'

/**
 * **The one writer of an evening's date** (spec 54), for the host and the co-host (`manageEvent`).
 *
 * The domain judges the date; an archived event is `409 event.immutable`, and an invitation that is switched
 * on cannot lose it (`guestInvite.needsDate`: switch it off first). A save that changes nothing writes and
 * audits nothing. Otherwise it is audited write-ahead (`event.dateSaved`, no content) and written in one
 * transaction with the invitation's change tracking, so that "L'invitation a changé" tells the guests who
 * replied (spec 45). Nothing else follows the date: the scheduled opening, the reply deadline and the reveal
 * stay where the host put them. The signal is `event.settingsChanged`, for the wall and the consoles.
 */

export interface SetEventDateInput {
  readonly eventId: EventId
  readonly actorId: UserId
  /** ISO 8601 with an offset, or `null` for no date. Without an hour only its day is read. */
  readonly startsAt: string | null
  readonly startTimeKnown: boolean
  readonly timeZone: string | null
  readonly endsAt: string | null
}

export interface SetEventDateDeps {
  readonly events: EventRepository
  readonly memberships: MembershipRepository
  readonly invites: Pick<GuestInviteRepository, 'findByEvent'>
  readonly audit: AuditRecorder
  readonly bus: EventBus
  readonly clock: Clock
}

export type SetEventDate = (input: SetEventDateInput) => Promise<Result<Event, DomainError>>

export const makeSetEventDate =
  ({ events, memberships, invites, audit, bus, clock }: SetEventDateDeps): SetEventDate =>
  async ({ eventId, actorId, startsAt, startTimeKnown, timeZone, endsAt }) => {
    const event = await events.findById(eventId)
    if (event === null) return err(DomainError.notFound('event.notFound'))

    const allowed = await requireEventRole(memberships, eventId, actorId, 'manageEvent')
    if (!allowed.ok) return allowed

    const writable = requireWritable(event)
    if (!writable.ok) return writable

    const date = parseEveningDate({ startsAt, startTimeKnown, timeZone, endsAt })
    if (!date.ok) return date

    const now = clock.now()
    const updated = event.withDate(date.value, now)
    if (!updated.ok) return updated

    const invite = await invites.findByEvent(eventId)
    if (invite?.enabled === true && date.value.startsAt === null) {
      return err(DomainError.invalid('guestInvite.needsDate'))
    }
    if (sameEveningDate(event.date, date.value)) return ok(event)

    const entry = AuditEntry.create({
      at: now,
      actor: { kind: 'member', userId: actorId },
      action: 'event.dateSaved',
      subject: { type: 'event', id: eventId },
      clientId: event.clientId,
      details: {},
    })
    if (!entry.ok) return entry
    await audit.record(entry.value)

    if (invite === null) {
      await events.saveDate(eventId, date.value, now)
    } else {
      const before = trackedDetails(invite.content)
      const after = trackedDetails({ ...invite.content, ...date.value })
      await events.saveDate(eventId, date.value, now, (state) =>
        trackDetailsChange({
          mailed: state.mailedDetails,
          before,
          after,
          changedAt: state.detailsChangedAt,
          now,
        }),
      )
    }
    bus.publish({ type: 'event.settingsChanged', eventId })

    return ok(updated.value)
  }
