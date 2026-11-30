import type { RsvpAnswer } from '../guestRsvps/rsvp'
import { guestMayWrite, type RsvpState } from '../guestRsvps/rsvpWindow'

/**
 * "L'adresse s'affiche quand vous répondez « Je viens »" (spec 33, §2.3): the one rule of who reads
 * the invitation's address when the host asked to keep it for those who come. The public page and
 * the address route ask here, and nowhere else.
 *
 * **What it is, and is not.** It keeps the address off a link that circulates (a forwarded message,
 * a link preview, a casual reader), for as long as answering is the way in. It does not keep it from
 * a determined holder of the link, who can answer "yes" with any name: the host sees that reply and
 * may delete it.
 */

/**
 * Whether the public page leaves the address out: the host asked, **and a guest may still answer
 * now** (the window is `open`, or `full`, where a yes goes to the waiting list). Once nobody can
 * answer (replies off, closed by the host or the deadline, the party begun) keeping it back would
 * keep it from every guest who had not answered yet, so the page shows it.
 */
export const addressHeldBack = (input: {
  readonly addressAfterReply: boolean
  readonly rsvpState: RsvpState
}): boolean => input.addressAfterReply && guestMayWrite(input.rsvpState)

/** Whether a reply opens the address: "yes" and "maybe", never "no" nor a place on the waiting list. */
export const replyOpensAddress = (answer: RsvpAnswer): boolean =>
  answer === 'yes' || answer === 'maybe'
