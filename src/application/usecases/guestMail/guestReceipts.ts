import { maskAddress, addressKey, parseGuestAddress } from '../../../domain/guestMail/guestAddress'
import type { Event } from '../../../domain/events/event'
import type { GuestInvite } from '../../../domain/guestInvites/guestInvite'
import { DomainError } from '../../../domain/shared/errors'
import type { GuestRsvpId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import {
  guestMail,
  guestMailBase,
  receiptDetails,
  type GuestMailLinks,
} from '../../../domain/mail/guestMails'
import type { SecretTokens } from '../../ports/secretTokens'
import { deliverGuestMail, type GuestMailDeps } from './deliverGuestMail'

/**
 * G1, the receipt a guest gets when they give an address with their reply (spec 45, ADR 0030), and the door the reply's
 * use cases take the address through.
 *
 * - **{@link GuestMailReceipts.ask}** judges what a call says about its address: absent leaves it, `null` erases it,
 *   an address is parsed (`400 rsvp.emailInvalid`) and **refused when the box cannot write to this event**
 *   (`409 rsvp.emailOff`: `GUEST_MAILS` off, no relay, the invitation's switch off, a taken-down event). The server
 *   refuses an address it would never write to, so no field exists, and no data, on a box without the feature.
 * - **{@link GuestMailReceipts.send}** is called **without being awaited**, after the reply is written: the edit link
 *   is in clear only in this request. It goes through `deliverGuestMail` (so the gate, the ceilings, the budget and
 *   the claim apply), keyed `receipt@<addressKey>`: **one receipt per address of a reply**, so a changed address gets
 *   its own, and writing the same address twice costs nothing. It never throws.
 *
 * Nothing here is logged with an address, a link or a token.
 */

/**
 * The page, the stop page and the one-click URL of a guest mail. `List-Unsubscribe` needs https: on a box served over
 * http the mail goes out with its stop link in the text and without the header.
 */
export const guestMailLinks = (
  publicUrl: string,
  inviteToken: string,
  stopToken: string,
): GuestMailLinks => ({
  pageUrl: `${publicUrl}/i/${inviteToken}`,
  stopUrl: `${publicUrl}/i/${inviteToken}/stop#s=${stopToken}`,
  unsubscribeUrl: publicUrl.startsWith('https://')
    ? `${publicUrl}/api/i/mail-stop/${stopToken}`
    : null,
})

export interface GuestMailReceiptDeps extends GuestMailDeps {
  readonly secrets: SecretTokens
  /** The configured origin, without a trailing slash. */
  readonly publicUrl: string
}

/** What G1 needs to write the mail. */
export interface ReceiptRequest {
  readonly event: Event
  readonly invite: GuestInvite
  readonly rsvpId: GuestRsvpId
  /** The invitation's token, for the page and the stop links. */
  readonly inviteToken: string
  /** The one link that edits the reply: the reply's own token, or the household's link. */
  readonly secret: { readonly kind: 'reply' | 'household'; readonly token: string }
  readonly now: Date
}

export interface GuestMailReceipts {
  ask(
    eventId: Event['id'],
    email: unknown,
  ): Promise<Result<{ change: { email: string; stopToken: string }; masked: string }, DomainError>>
  /** The address a reply holds, masked, or `null`. */
  maskedOf(event: Event, rsvpId: GuestRsvpId): Promise<string | null>
  /** Whether this address is the one the reply already holds (no new receipt is due). */
  holds(event: Event, rsvpId: GuestRsvpId, address: string): Promise<boolean>
  send(request: ReceiptRequest): Promise<void>
  /** Resolves when every receipt started has finished (tests, shutdown). */
  idle(): Promise<void>
}

export const makeGuestMailReceipts = (deps: GuestMailReceiptDeps): GuestMailReceipts => {
  const inFlight = new Set<Promise<void>>()

  const deliver = async (request: ReceiptRequest): Promise<void> => {
    try {
      const { event, invite, rsvpId } = request
      const contact = await deps.contacts.findByRsvp(event.id, rsvpId)
      const startsAt = invite.content.startsAt
      // The page is served only with a start; a reply whose address is gone has no one to write to.
      if (contact === null || startsAt === null) return
      const base = guestMailBase({
        content: invite.content,
        eventName: event.name.value,
        startsAt,
        links: guestMailLinks(deps.publicUrl, request.inviteToken, contact.stopToken),
      })
      const editUrl =
        request.secret.kind === 'household'
          ? `${base.pageUrl}#f=${request.secret.token}`
          : `${base.pageUrl}#r=${request.secret.token}`
      await deliverGuestMail(deps, {
        eventId: event.id,
        rsvpId,
        kind: 'receipt',
        // One G1 per reply **and per address**: a changed address is a new G1, and going back to an address that already
        // had its G1 (A, then B, then A the same day) sends none again. Intended (guestReceipt.test.ts pins it).
        key: `receipt@${addressKey(contact.email, deps.digest)}`,
        fresh: true,
        quiet: false,
        now: request.now,
        build: (to, _contact, rsvp) =>
          guestMail(to, { ...base, kind: 'receipt', ...receiptDetails(rsvp), editUrl }),
      })
    } catch (error) {
      // By name only: the message of a store may carry an address or a link.
      deps.logger.error('a guest receipt failed', {
        error: error instanceof Error ? error.name : 'unknown',
      })
    }
  }

  return {
    async ask(eventId, email) {
      const parsed = parseGuestAddress(email)
      if (!parsed.ok) return parsed
      // The mail's own door: relay, feature, the invitation's switch, the event and its client.
      if (!deps.mailer.canDeliver || !(await deps.gate(eventId, 'receipt'))) {
        return err(DomainError.conflict('rsvp.emailOff'))
      }
      return ok({
        change: { email: parsed.value, stopToken: deps.secrets.mint().token },
        masked: maskAddress(parsed.value),
      })
    },

    async maskedOf(event, rsvpId) {
      const contact = await deps.contacts.findByRsvp(event.id, rsvpId)
      return contact === null ? null : maskAddress(contact.email)
    },

    async holds(event, rsvpId, address) {
      return (await deps.contacts.findByRsvp(event.id, rsvpId))?.email === address
    },

    send(request) {
      const started = deliver(request).finally(() => inFlight.delete(started))
      inFlight.add(started)
      return started
    },

    async idle() {
      await Promise.all([...inFlight])
    },
  }
}

/** What a reply's use case does with the address its call carries (see {@link GuestMailReceipts.ask}). */
export type ContactAsk =
  | { readonly kind: 'none'; readonly change: { readonly remove: true } | undefined }
  | {
      readonly kind: 'address'
      readonly change: { readonly email: string; readonly stopToken: string }
      /** The address in the call, masked. */
      readonly masked: string
      readonly receipts: GuestMailReceipts
    }

/**
 * {@link GuestMailReceipts.ask} for a use case that may have no receipts wired (a box that was built without the
 * feature): an address is then refused, and an erasure or silence asks nothing.
 */
export const askContact = async (
  receipts: GuestMailReceipts | undefined,
  eventId: Event['id'],
  email: unknown,
): Promise<Result<ContactAsk, DomainError>> => {
  if (email === undefined) return ok({ kind: 'none', change: undefined })
  if (email === null) return ok({ kind: 'none', change: { remove: true } })
  if (receipts === undefined) return err(DomainError.conflict('rsvp.emailOff'))
  const asked = await receipts.ask(eventId, email)
  return asked.ok ? ok({ kind: 'address', receipts, ...asked.value }) : asked
}
