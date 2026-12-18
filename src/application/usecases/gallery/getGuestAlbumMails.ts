import { DomainError } from '../../../domain/shared/errors'
import type { EventId, UserId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { EventRepository } from '../../ports/eventRepository'
import type { ShareLinkRepository } from '../../ports/shareLinkRepository'
import type { MembershipRepository } from '../../ports/userRepository'
import type { AlbumForecast, GuestAlbumMails } from '../guestMail/albumGuestMails'
import { requireEventRole, requireReachable } from '../shared/eventRole'

/**
 * What the host's "send the album" card and the link panel say about the mail to the guests (spec 45, G7): how many guests
 * the next link would be mailed to, and how the current link's round stands (`planned`, `sent`, `unsent`, `done`). Numbers only, **never an address or a
 * link**. Same guard as `getShareLink`, which the console asks beside it; `audience` is 0 whenever the box would write to
 * nobody (no relay, mails off, cancelled invitation...), so the console shows the choice only when it means something.
 */

export interface GetGuestAlbumMailsInput {
  readonly eventId: EventId
  readonly actorId: UserId
  /** Whether to work out the audience too: a poll of a round in flight does not need it. */
  readonly withAudience: boolean
}

export interface GetGuestAlbumMailsDeps {
  readonly events: EventRepository
  readonly shareLinks: ShareLinkRepository
  readonly memberships: MembershipRepository
  readonly albumMails: Pick<GuestAlbumMails, 'forecast'>
}

export type GetGuestAlbumMails = (
  input: GetGuestAlbumMailsInput,
) => Promise<Result<AlbumForecast, DomainError>>

export const makeGetGuestAlbumMails =
  ({ events, shareLinks, memberships, albumMails }: GetGuestAlbumMailsDeps): GetGuestAlbumMails =>
  async ({ eventId, actorId, withAudience }) => {
    const event = await events.findById(eventId)
    if (event === null) return err(DomainError.notFound('event.notFound'))
    const allowed = await requireEventRole(memberships, eventId, actorId, 'manageEvent')
    if (!allowed.ok) return allowed
    const reachable = requireReachable(event)
    if (!reachable.ok) return reachable
    const link = await shareLinks.findCurrent(eventId)
    return ok(await albumMails.forecast(event, link === null ? null : link.id, withAudience))
  }
