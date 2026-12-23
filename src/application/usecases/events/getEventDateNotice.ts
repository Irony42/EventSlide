import { CHANGE_MAILS_PER_EVENT } from '../../../domain/guestMail/guestMailLimits'
import type { DomainError } from '../../../domain/shared/errors'
import type { EventId, UserId } from '../../../domain/shared/ids'
import { ok, type Result } from '../../../domain/shared/result'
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
 * **What saving another date would mail** (spec 54), told to the host before they save: how many guests who
 * replied with an address receive "L'invitation a changé", or why nobody does. A number, never an address.
 * The mail's own limits are not promised away here: two hours after the last change, one a day, none once the
 * new date has passed (the screen knows that one, it holds the date).
 */

export type NoNoticeReason =
  'noRelay' | 'inviteOff' | 'cancelled' | 'mailsOff' | 'noAddress' | 'capReached'

export interface EventDateNotice {
  readonly willMail: number
  /** `null` exactly when `willMail` is above 0. */
  readonly reason: NoNoticeReason | null
}

export interface GetEventDateNoticeDeps {
  readonly events: EventRepository
  readonly memberships: MembershipRepository
  readonly invites: Pick<GuestInviteRepository, 'findByEvent' | 'findChangeState'>
  readonly rsvps: Pick<GuestRsvpRepository, 'findById' | 'listByEvent' | 'yesPeople'>
  readonly contacts: Pick<GuestContactRepository, 'findByRsvp' | 'findByRsvps'>
  readonly mailer: Pick<Mailer, 'canDeliver'>
  readonly gate: GuestMailDeps['gate']
}

export type GetEventDateNotice = (input: {
  readonly eventId: EventId
  readonly actorId: UserId
}) => Promise<Result<EventDateNotice, DomainError>>

export const makeGetEventDateNotice =
  ({
    events,
    memberships,
    invites,
    rsvps,
    contacts,
    mailer,
    gate,
  }: GetEventDateNoticeDeps): GetEventDateNotice =>
  async ({ eventId, actorId }) => {
    const opened = await openGuestInvite({ events, memberships }, eventId, actorId, 'read')
    if (!opened.ok) return opened
    const nobody = (reason: NoNoticeReason) => ok({ willMail: 0, reason })

    if (!mailer.canDeliver) return nobody('noRelay')
    const invite = await invites.findByEvent(eventId)
    if (invite === null || !invite.enabled) return nobody('inviteOff')
    if (invite.cancelledAt !== null) return nobody('cancelled')
    if (!(await gate(eventId, 'changed'))) return nobody('mailsOff')
    const count = (await groupRecipients({ rsvps, contacts }, eventId, 'changed')).length
    if (count === 0) return nobody('noAddress')
    const state = await invites.findChangeState(eventId)
    // A round already half sent is finished whatever the count.
    if (
      state !== null &&
      state.changeRoundAt === null &&
      state.changeMailsSent >= CHANGE_MAILS_PER_EVENT
    ) {
      return nobody('capReached')
    }
    return ok({ willMail: count, reason: null })
  }
