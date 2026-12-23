import { eveningDateEchoed } from '../../../domain/events/eveningDate'
import type { Event } from '../../../domain/events/event'
import { GuestInvite } from '../../../domain/guestInvites/guestInvite'
import type { GuestInviteContentPatch } from '../../../domain/guestInvites/guestInviteContent'
import { trackDetailsChange, trackedDetails } from '../../../domain/guestMail/trackedDetails'
import { DomainError } from '../../../domain/shared/errors'
import type { EventId, UserId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { AuditRecorder } from '../../ports/auditLog'
import type { Clock } from '../../ports/clock'
import type { EventRepository } from '../../ports/eventRepository'
import type { GuestInviteRepository } from '../../ports/guestInviteRepository'
import type { IdGenerator } from '../../ports/idGenerator'
import type { MembershipRepository } from '../../ports/userRepository'
import { mintGuestInviteToken, openGuestInvite, recordGuestInviteAct } from './guestInviteAccess'
import type { HostGuestInvite } from './getGuestInvite'

/**
 * The owner writes the invitation (spec 29): title, place, word, language. **An absent
 * field is left as it was, `null` clears it**; the domain parses every field, one code each.
 *
 * **The date is not written here** (spec 54): it is the event's, saved by `setEventDate`. A tab opened
 * before that still sends `startsAt`, `endsAt` and `timeZone`: saying what the evening already says, to
 * the minute, they are ignored; anything else is `409 guestInvite.dateBelongsToEvent` and **nothing** is
 * written.
 *
 * The first save creates the row, switched **off**, with a fresh token and the event's wall language
 * unless the save names another: a link exists from then on but answers nothing until the host
 * switches it on. Saving never changes the switch or the token.
 *
 * Audited (`event.guestInviteSaved`, no content), write-ahead, once the content is known to be
 * valid: a refused save leaves no line. A save that changes nothing writes and audits nothing.
 * What is written is the **content only** (`saveContent`): an invitation read a moment ago cannot put
 * back an older switch or token over what somebody changed since.
 *
 * **Spec 45 (G4)**: a save that moves the venue's name or the postal address leaves a trace for
 * the sweep (a save of the date does the same): the details last mailed (the content this save replaces, the first time) and the moment of this change.
 * Putting the details back where they were clears the trace, so nothing is mailed for a correction reverted in time.
 */

export interface SaveGuestInviteInput extends GuestInviteContentPatch {
  /** Only from a tab older than spec 54: compared with the event's date, never written. */
  readonly startsAt?: unknown
  readonly endsAt?: unknown
  readonly timeZone?: unknown
  /** Spec 45: the invitation's own switch for the mails to guests. Absent leaves it as it was. */
  readonly guestMails?: boolean
  readonly eventId: EventId
  readonly actorId: UserId
}

export interface SaveGuestInviteDeps {
  readonly events: EventRepository
  readonly memberships: MembershipRepository
  readonly invites: GuestInviteRepository
  readonly audit: AuditRecorder
  readonly ids: IdGenerator
  readonly clock: Clock
}

export type SaveGuestInvite = (
  input: SaveGuestInviteInput,
) => Promise<Result<HostGuestInvite, DomainError>>

export const makeSaveGuestInvite =
  ({ events, memberships, invites, audit, ids, clock }: SaveGuestInviteDeps): SaveGuestInvite =>
  async ({ eventId, actorId, guestMails, startsAt, endsAt, timeZone, ...patch }) => {
    const opened = await openGuestInvite({ events, memberships }, eventId, actorId, 'write')
    if (!opened.ok) return opened
    const event = opened.value
    const now = clock.now()
    if (!eveningDateEchoed(event.date, { startsAt, endsAt, timeZone })) {
      return err(DomainError.conflict('guestInvite.dateBelongsToEvent'))
    }

    const held = await invites.findByEvent(eventId)
    let current = held
    if (current === null) {
      const token = mintGuestInviteToken(ids)
      if (!token.ok) return token
      current = GuestInvite.blank(
        eventId,
        token.value,
        event.settings.wallLanguage,
        now,
        event.date,
      )
    }

    const saved = current.withContent(patch, now)
    if (!saved.ok) return saved
    // A save that changes nothing is not an edit: nothing is written, dated or audited, and a
    // `PUT {}` before anything was written creates no row, it answers what a read would.
    const contentUnchanged = saved.value === current
    // Only the mails' switch asked for, on an invitation that exists: nothing else is written.
    if (contentUnchanged && (guestMails === undefined || held === null)) {
      return ok({ event, invite: held })
    }

    if (!contentUnchanged) {
      const recorded = await recordGuestInviteAct(
        audit,
        event,
        actorId,
        'event.guestInviteSaved',
        now,
      )
      if (!recorded.ok) return recorded
      if (held === null) await invites.create(saved.value)
      else {
        // One transaction for the content and its trace: a sweep cannot settle a round between the two.
        const before = trackedDetails(held.content)
        const after = trackedDetails(saved.value.content)
        await invites.saveContent(saved.value, (state) =>
          trackDetailsChange({
            mailed: state.mailedDetails,
            before,
            after,
            changedAt: state.detailsChangedAt,
            now,
          }),
        )
      }
    }

    if (guestMails !== undefined) {
      const switched = await switchGuestMails({ audit, invites }, event, actorId, guestMails, now)
      if (!switched.ok) return switched
    }
    return ok({ event, invite: saved.value })
  }

/**
 * Turns the mails to guests on or off (spec 45): audited once per real change, never with an address.
 * The invitation row exists by now.
 */
const switchGuestMails = async (
  { audit, invites }: Pick<SaveGuestInviteDeps, 'audit' | 'invites'>,
  event: Event,
  actorId: UserId,
  on: boolean,
  now: Date,
): Promise<Result<void, DomainError>> => {
  const held = await invites.findMailSettings(event.id)
  if (held === null || held.guestMails === on) return ok(undefined)
  const recorded = await recordGuestInviteAct(
    audit,
    event,
    actorId,
    'event.guestMailsSwitched',
    now,
  )
  if (!recorded.ok) return recorded
  await invites.setGuestMails(event.id, on)
  return ok(undefined)
}
