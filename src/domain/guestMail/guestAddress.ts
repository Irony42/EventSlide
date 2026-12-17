import { isSingleMailbox } from '../mail/outgoingMail'
import { DomainError } from '../shared/errors'
import { err, ok, type Result } from '../shared/result'

/** RFC 5321's path limit. */
export const GUEST_ADDRESS_MAX_CHARS = 254

const CONTROL_CHARACTER = /\p{Cc}/u

/**
 * The address a guest gives with their reply (spec 45, section 4): **one mailbox** (`isSingleMailbox`, the rule every
 * mailer applies), 254 characters at most, no control character, lower-cased. Anything else is `rsvp.emailInvalid`, the
 * one code the form shows. Surrounding spaces are dropped; a line break anywhere is refused, not folded.
 */
export const parseGuestAddress = (raw: unknown): Result<string, DomainError> => {
  if (typeof raw !== 'string' || CONTROL_CHARACTER.test(raw)) {
    return err(DomainError.invalid('rsvp.emailInvalid'))
  }
  const address = raw.trim().toLowerCase()
  if (address.length === 0 || address.length > GUEST_ADDRESS_MAX_CHARS) {
    return err(DomainError.invalid('rsvp.emailInvalid'))
  }
  return isSingleMailbox(address) ? ok(address) : err(DomainError.invalid('rsvp.emailInvalid'))
}

/**
 * `a***@domaine.fr`: what the guest's own page shows of the address they gave, and nothing that identifies the
 * mailbox to someone who reads over their shoulder. The first character of the local part, three stars, the domain.
 */
export const maskAddress = (address: string): string => {
  const at = address.lastIndexOf('@')
  const first = [...address.slice(0, at)][0] ?? ''
  return `${first}***${address.slice(at)}`
}

/**
 * What the per-address ceilings count by: the SHA-256 of the normalised address, **without a salt** (a salt per event
 * would count the same mailbox once per event, which is the abuse the ceiling is for). The digest is computed by the
 * caller (`hash`): the domain has no `node:crypto`. A digest is not an address, and the table that holds it holds no
 * other personal data.
 */
export const addressKey = (address: string, hash: (text: string) => string): string =>
  hash(address.trim().toLowerCase())
