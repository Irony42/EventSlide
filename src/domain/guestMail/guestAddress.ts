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
/** A last label of letters (two at least), or a punycode one (`xn--…`). */
const TOP_LEVEL_LABEL = /^(?:\p{L}{2,}|xn--[a-z0-9-]+)$/u

/**
 * Whether the part after the `@` can be a name on the Internet: at least two non-empty labels, the last one a real
 * top-level domain, and no bracketed literal (`lea@[127.0.0.1]`). That refuses `lea@localhost` and `lea@intranet`:
 * the relay would take them and write inside its own network.
 */
const hasPublicDomain = (address: string): boolean => {
  const domain = address.slice(address.lastIndexOf('@') + 1)
  if (domain.includes('[')) return false
  const labels = domain.split('.')
  const last = labels[labels.length - 1] ?? ''
  return (
    labels.length >= 2 && labels.every((label) => label.length > 0) && TOP_LEVEL_LABEL.test(last)
  )
}

export const parseGuestAddress = (raw: unknown): Result<string, DomainError> => {
  if (typeof raw !== 'string' || CONTROL_CHARACTER.test(raw)) {
    return err(DomainError.invalid('rsvp.emailInvalid'))
  }
  const address = raw.trim().toLowerCase()
  if (address.length === 0 || address.length > GUEST_ADDRESS_MAX_CHARS) {
    return err(DomainError.invalid('rsvp.emailInvalid'))
  }
  return isSingleMailbox(address) && hasPublicDomain(address)
    ? ok(address)
    : err(DomainError.invalid('rsvp.emailInvalid'))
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
