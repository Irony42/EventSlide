import type { GuestRsvp, RsvpAnswer } from '../guestRsvps/rsvp'
import type { GuestMailKind } from './guestMailKind'

/**
 * Whose reply each mail is for (spec 45, section 3.1, decision 45-8). **Read again just before every send**: a reply
 * that became "non" or "liste d'attente" since the mail was noted receives nothing.
 *
 * - G1 (`receipt`) and G2 (`recover`): whatever the answer, because the mail is about the reply itself;
 * - G3 (`promoted`) and G5 (`eve`): `yes` only; G6 (`maybeNudge`): `maybe` only;
 * - G4 (`changed`), G8 (`cancelled`), G8b (`restored`): `yes`, `maybe` and `waitlist`;
 * - G7 (`album`): `yes` and `maybe`.
 *
 * A reply the **host typed** (`source = 'host'`) never receives a guest mail: no address was ever given with it.
 */
const ANSWERS: Readonly<Record<GuestMailKind, readonly RsvpAnswer[]>> = {
  receipt: ['yes', 'maybe', 'no', 'waitlist'],
  recover: ['yes', 'maybe', 'no', 'waitlist'],
  promoted: ['yes'],
  changed: ['yes', 'maybe', 'waitlist'],
  eve: ['yes'],
  maybeNudge: ['maybe'],
  album: ['yes', 'maybe'],
  cancelled: ['yes', 'maybe', 'waitlist'],
  restored: ['yes', 'maybe', 'waitlist'],
}

export const guestMailRecipients = (
  kind: GuestMailKind,
  rsvp: Pick<GuestRsvp, 'answer' | 'source'>,
): boolean => rsvp.source !== 'host' && ANSWERS[kind].includes(rsvp.answer)

/** The replies of a list that `kind` is written to. */
export const filterGuestMailRecipients = <T extends Pick<GuestRsvp, 'answer' | 'source'>>(
  kind: GuestMailKind,
  rsvps: readonly T[],
): T[] => rsvps.filter((rsvp) => guestMailRecipients(kind, rsvp))
