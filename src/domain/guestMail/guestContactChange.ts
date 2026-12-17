import { ADDRESS_CHANGES_PER_REPLY_PER_DAY } from './guestMailLimits'

/** The address a reply holds, as the storage reads it back, for {@link decideContactChange}. */
export interface HeldContact {
  readonly email: string
  readonly stopToken: string
  /** Changes made on {@link HeldContact.addressChangesDay}. */
  readonly addressChanges: number
  /** The UTC day (`YYYY-MM-DD`) the counter is for, `null` when none was ever counted. */
  readonly addressChangesDay: string | null
}

/** What a reply says about its address: set one, or erase it. Absent (`undefined`) leaves it alone. */
export type ContactChange =
  { readonly email: string; readonly stopToken: string } | { readonly remove: true }

export type ContactDecision =
  /** Nothing to write: no change asked, or the same address again (which costs no change). */
  | { readonly kind: 'keep' }
  /** Erase the address if there is one. Costs nothing. */
  | { readonly kind: 'remove' }
  /** The address would change a fourth time today: nothing is written, not even the reply. */
  | { readonly kind: 'refused' }
  /** Write this row (the counter and its day included): a first address, or a different one. */
  | {
      readonly kind: 'write'
      readonly email: string
      readonly stopToken: string
      readonly addressChanges: number
      readonly addressChangesDay: string
    }

/**
 * The one decision about a reply's address that the fake and the SQLite adapter both run, inside the transaction
 * that decides the reply (as `rsvpAdmissionFor` is shared): a first address or a different one is a **change**,
 * counted per reply and per UTC day (`ADDRESS_CHANGES_PER_REPLY_PER_DAY`); the counter starts again on a new day.
 * The same address again costs nothing and keeps its stop token (the links already mailed still work); erasing costs
 * nothing.
 */
export const decideContactChange = (
  held: HeldContact | null,
  change: ContactChange | undefined,
  day: string,
): ContactDecision => {
  if (change === undefined) return { kind: 'keep' }
  if ('remove' in change) return { kind: 'remove' }
  if (held !== null && held.email === change.email) return { kind: 'keep' }
  const changesToday = held !== null && held.addressChangesDay === day ? held.addressChanges : 0
  if (changesToday >= ADDRESS_CHANGES_PER_REPLY_PER_DAY) return { kind: 'refused' }
  return {
    kind: 'write',
    email: change.email,
    stopToken: change.stopToken,
    addressChanges: changesToday + 1,
    addressChangesDay: day,
  }
}
