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
import { cancelledKey } from './cancelKeys'
import { guestMailLinks } from './guestReceipts'

/**
 * **Sending one mail of the queue** (spec 45, section 5: G3, G8 and G8b): what the request that queued it and the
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
  /** `held` when the caller already took this mail's place in the day's budget (a batch of ten). */
  budget: 'take' | 'held' = 'take',
): Promise<GuestDeliveryOutcome | null> => {
  const { kind } = row
  if (kind !== 'promoted' && kind !== 'cancelled' && kind !== 'restored') return null
  const { startsAt } = invite.content
  // The page is served only with a start. A party that has begun is no news, except that it was cancelled: G8 is bound
  // by its week only (spec 45, section 3.1).
  const fresh = startsAt !== null && now < row.dueUntil && (kind === 'cancelled' || now < startsAt)
  // G8 is for the cancellation of **this** round only, G8b only while the party is not cancelled: a row of an earlier
  // round, or one the invitation's state has overtaken, is settled and never leaves, uncounted (spec 45, section 3.1).
  const overtaken =
    (kind === 'cancelled' &&
      (invite.cancelledAt === null || row.key !== cancelledKey(invite.cancelledAt))) ||
    (kind === 'restored' && invite.cancelledAt !== null)
  if (overtaken) {
    await deps.ledger.note(row.rsvpId, event.id, row.kind, row.key, now, 'skipped')
    return 'stale'
  }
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
    budget,
    build: (to, contact) =>
      guestMail(to, {
        ...guestMailBase({
          content: invite.content,
          eventName: event.name.value,
          startsAt,
          links: guestMailLinks(deps.publicUrl, invite.token.value, contact.stopToken),
        }),
        kind,
      }),
  })
}
