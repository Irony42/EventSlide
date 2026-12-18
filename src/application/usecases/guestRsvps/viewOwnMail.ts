import type { DomainError } from '../../../domain/shared/errors'
import { ok, type Result } from '../../../domain/shared/result'
import type { GuestMailReceipts } from '../guestMail/guestReceipts'
import { findOwnReply, type OwnReplyDeps, type OwnRsvpInput } from './ownRsvp'
import { openPublicRsvp, type PublicRsvpDeps } from './publicRsvpAccess'

/**
 * What a guest reads of the address they gave (spec 45): the address **masked** (`a***@domaine.fr`), or `null` when
 * they gave none, stopped, or the box takes none. Behind the same two keys as their own reply (the invitation's page,
 * then the reply's token or the household's link, bound to the event: the same `404`s), and it never answers more than
 * the masked form.
 */
export interface ViewOwnMailDeps extends PublicRsvpDeps, OwnReplyDeps {
  readonly guestMail?: Pick<GuestMailReceipts, 'maskedOf'>
}

export type ViewOwnMail = (input: OwnRsvpInput) => Promise<Result<string | null, DomainError>>

export const makeViewOwnMail =
  (deps: ViewOwnMailDeps): ViewOwnMail =>
  async ({ token, ...key }) => {
    const opened = await openPublicRsvp(deps, token)
    if (!opened.ok) return opened
    const own = await findOwnReply(deps, opened.value.event, key)
    if (!own.ok) return own
    if (deps.guestMail === undefined) return ok(null)
    return ok(await deps.guestMail.maskedOf(opened.value.event, own.value.rsvp.id))
  }
