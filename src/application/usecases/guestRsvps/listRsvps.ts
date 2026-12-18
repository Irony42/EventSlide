import type { Event } from '../../../domain/events/event'
import type { GuestInvite } from '../../../domain/guestInvites/guestInvite'
import type { GuestRsvp } from '../../../domain/guestRsvps/rsvp'
import { narrowMoments } from '../../../domain/guestRsvps/rsvpFormMoments'
import type { RsvpSettings } from '../../../domain/guestRsvps/rsvpSettings'
import type { RsvpStats } from '../../../domain/guestRsvps/rsvpStats'
import type { DomainError } from '../../../domain/shared/errors'
import type { EventId, GuestRsvpId, UserId } from '../../../domain/shared/ids'
import { ok, type Result } from '../../../domain/shared/result'
import type { PromoteGuestMail } from '../guestMail/promoteGuestMail'
import type { Clock } from '../../ports/clock'
import type { GuestContactRepository } from '../../ports/guestContactRepository'
import type { GuestInviteRepository } from '../../ports/guestInviteRepository'
import type { GuestHouseholdRepository } from '../../ports/guestHouseholdRepository'
import type { GuestRsvpRepository } from '../../ports/guestRsvpRepository'
import type { MailPreferenceRepository } from '../../ports/mailPreferenceRepository'
import { openRsvps, statsAndSituation, type RsvpAccessDeps, type RsvpSituation } from './rsvpAccess'

/**
 * The host's replies page (spec 30): every reply, the figures (one function for the table, the
 * phone and the export), how many the host has not seen yet, and the date the replies will be
 * erased. Reading marks nothing as seen (`markRsvpsSeen` does).
 */

export interface ListRsvpsInput {
  readonly eventId: EventId
  readonly actorId: UserId
}

export interface RsvpList extends RsvpSituation {
  readonly event: Event
  readonly invite: GuestInvite | null
  readonly settings: RsvpSettings
  readonly rsvps: readonly GuestRsvp[]
  readonly stats: RsvpStats
  readonly unseen: number
  /** The caller ticked the daily summary of the replies for this event (spec 32, R2). */
  readonly rsvpDigest: boolean
  /** The replies that gave an address (spec 45): who has an envelope. Never the address. */
  readonly withMail: ReadonlySet<GuestRsvpId>
  /**
   * The replies a promotion would write to **now** (spec 45, G3): they gave an address, and the box, the invitation and the
   * event let a mail leave (`PromoteGuestMail.canAnnounce`). The button says "prévenir par e-mail" for these only.
   */
  readonly mailOnPromote: ReadonlySet<GuestRsvpId>
  /** How many replies of the event gave an address, the replies the list holds or not. */
  readonly mailCount: number
  /** The invitation's own switch for the mails to guests (on by default). */
  readonly guestMails: boolean
  /** Mails to guests that could not leave before they stopped being worth sending (the day's limit, a gap, the quiet hours): a number only, **0 once the party has begun**. */
  readonly unsentGuestMails: number
}

export interface ListRsvpsDeps extends RsvpAccessDeps {
  readonly rsvps: Pick<GuestRsvpRepository, 'listByEvent' | 'unseenCount'>
  readonly households: Pick<GuestHouseholdRepository, 'listByEvent'>
  readonly preferences: Pick<MailPreferenceRepository, 'digestFor'>
  readonly invites: Pick<
    GuestInviteRepository,
    'findByEvent' | 'findRsvpSettings' | 'findMailSettings'
  >
  readonly contacts: Pick<GuestContactRepository, 'withContact' | 'countFor'>
  readonly promotion: Pick<PromoteGuestMail, 'canAnnounce'>
  readonly clock: Clock
}

export type ListRsvps = (input: ListRsvpsInput) => Promise<Result<RsvpList, DomainError>>

export const makeListRsvps =
  (deps: ListRsvpsDeps): ListRsvps =>
  async ({ eventId, actorId }) => {
    const opened = await openRsvps(deps, eventId, actorId, 'read')
    if (!opened.ok) return opened
    const rsvps = await deps.rsvps.listByEvent(eventId)
    // The households the figures call "sans réponse" (the list holds 500 at most).
    const households = await deps.households.listByEvent(eventId)
    // What the table, the print and the detail say of a reply's moments: today's, and its household's.
    const shown = narrowMoments(rsvps, opened.value.settings.form.moments, households)
    const { stats, situation } = statsAndSituation(
      opened.value,
      rsvps,
      deps.clock.now(),
      households,
    )
    const withMail = await deps.contacts.withContact(
      eventId,
      shown.map((rsvp) => rsvp.id),
    )
    const open =
      withMail.size > 0 &&
      opened.value.invite !== null &&
      (await deps.promotion.canAnnounce(opened.value.event, opened.value.invite))
    const mailSettings = await deps.invites.findMailSettings(eventId)
    const startsAt = opened.value.invite?.content.startsAt ?? null
    const partyBegun = startsAt !== null && deps.clock.now().getTime() >= startsAt.getTime()
    return ok({
      ...opened.value,
      ...situation,
      rsvps: shown,
      stats,
      unseen: await deps.rsvps.unseenCount(eventId, actorId),
      rsvpDigest: (await deps.preferences.digestFor(eventId, actorId)).on,
      withMail,
      mailOnPromote: open ? withMail : new Set(),
      mailCount: await deps.contacts.countFor(eventId),
      guestMails: mailSettings?.guestMails ?? true,
      // Said until the party begins: after it, a mail that could not leave is no longer something the host can act on.
      unsentGuestMails: partyBegun ? 0 : (mailSettings?.unsentGuestMails ?? 0),
    })
  }
