import type { Event } from '../../../domain/events/event'
import type { GuestInvite } from '../../../domain/guestInvites/guestInvite'
import { guestMail, guestMailBase } from '../../../domain/mail/guestMails'
import type { GuestRsvpId } from '../../../domain/shared/ids'
import type { PendingGuestMail } from '../../ports/guestMailLedger'
import {
  deliverGuestMail,
  settleStale,
  type GuestDeliveryOutcome,
  type GuestMailDeps,
} from './deliverGuestMail'
import { guestMailLinks } from './guestReceipts'

/**
 * **Sending one mail of the queue** (spec 45, section 5: G3 now, G8 and G8b later): what the request that queued it and the
 * sweep that replays it both do, so the two cannot differ. It builds the mail from the invitation and goes through
 * `deliverGuestMail` (gate, ceilings, budget, claim: one mail only, whoever gets there first).
 *
 * A kind the queue does not know how to write yet answers `null` and is left alone.
 */

export interface QueuedMailDeps extends GuestMailDeps {
  /** The configured origin, without a trailing slash. */
  readonly publicUrl: string
}

export interface QueuedMail {
  readonly rsvpId: GuestRsvpId
  readonly kind: PendingGuestMail['kind']
  readonly key: string
  /** The last instant the mail is still worth sending. */
  readonly dueUntil: Date
}

export const deliverQueuedMail = async (
  deps: QueuedMailDeps,
  event: Event,
  invite: GuestInvite,
  row: QueuedMail,
  now: Date,
  quiet: boolean,
): Promise<GuestDeliveryOutcome | null> => {
  if (row.kind !== 'promoted') return null
  const { startsAt } = invite.content
  // The page is served only with a start; a party that has begun is no news.
  const fresh = startsAt !== null && now < row.dueUntil && now < startsAt
  if (startsAt === null) {
    // The page is not served any more: the mail is over, and counted when it was wanted (as when it is found stale below).
    await settleStale(deps, { ...row, eventId: event.id, now }, true)
    return 'stale'
  }
  return deliverGuestMail(deps, {
    eventId: event.id,
    rsvpId: row.rsvpId,
    kind: row.kind,
    key: row.key,
    fresh,
    countIfStale: true,
    quiet,
    now,
    build: (to, contact) =>
      guestMail(to, {
        ...guestMailBase({
          content: invite.content,
          eventName: event.name.value,
          startsAt,
          links: guestMailLinks(deps.publicUrl, invite.token.value, contact.stopToken),
        }),
        kind: 'promoted',
      }),
  })
}
