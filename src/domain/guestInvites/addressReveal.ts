import type { RsvpAnswer } from '../guestRsvps/rsvp'

/**
 * "L'adresse s'affiche quand vous répondez « Je viens »" (spec 33, §2.3): the one rule of who reads
 * the invitation's address when the host asked to keep it for those who come. The public page and
 * every reply a guest reads ask here, and nowhere else.
 */

/**
 * Whether the public page leaves the address out. **Only while replies are switched on**: without
 * them nobody can answer, so keeping the address back would keep it from everyone.
 */
export const addressHeldBack = (input: {
  readonly addressAfterReply: boolean
  readonly rsvpEnabled: boolean
}): boolean => input.addressAfterReply && input.rsvpEnabled

/** Whether a reply opens the address: "yes" and "maybe", never "no" nor a place on the waiting list. */
export const replyOpensAddress = (answer: RsvpAnswer): boolean =>
  answer === 'yes' || answer === 'maybe'
