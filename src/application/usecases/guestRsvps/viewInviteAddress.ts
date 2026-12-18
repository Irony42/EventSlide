import { replyOpensAddress } from '../../../domain/guestInvites/addressReveal'
import { DomainError } from '../../../domain/shared/errors'
import { err, ok, type Result } from '../../../domain/shared/result'
import { findOwnReply, type OwnReplyDeps } from './ownRsvp'
import { openPublicRsvp, type PublicRsvpDeps } from './publicRsvpAccess'

/**
 * The invitation's address for a guest who answered (spec 33, section 2.3): the host keeps it for
 * those who come, the page leaves it out, and a guest whose reply is "yes" or "maybe" asks for it
 * here with the key to that reply (their own token, or their household's link).
 *
 * - The page's door first: `404 guestInvite.notAvailable`, the same answer as the page.
 * - A page that is `over` has no address for anyone (spec 29): the same `404`.
 * - The key, bound to this event: `404 rsvp.notFound` (`findOwnReply`).
 * - A reply that is "no" or on the waiting list: `403 guestInvite.addressForReplies`. The guest
 *   knows their own answer; nothing is told that they did not already hold.
 *
 * The address is answered whether or not the host keeps it back today (a switch turned off while a
 * guest's page was open is no reason to refuse), and may be `null` when the host wrote none.
 */

export type ViewInviteAddressDeps = PublicRsvpDeps & OwnReplyDeps

export type ViewInviteAddress = (input: {
  readonly token: unknown
  readonly editToken: unknown
  readonly householdToken?: unknown
}) => Promise<Result<{ readonly address: string | null }, DomainError>>

export const makeViewInviteAddress =
  (deps: ViewInviteAddressDeps): ViewInviteAddress =>
  async ({ token, ...key }) => {
    const opened = await openPublicRsvp(deps, token)
    if (!opened.ok) return opened
    const { event, invite, served } = opened.value
    if (served.state === 'over' || served.state === 'cancelled') {
      return err(DomainError.notFound('guestInvite.notAvailable'))
    }

    const own = await findOwnReply(deps, event, key)
    if (!own.ok) return own
    if (!replyOpensAddress(own.value.rsvp.answer)) {
      return err(DomainError.forbidden('guestInvite.addressForReplies'))
    }
    return ok({ address: invite.content.address })
  }
