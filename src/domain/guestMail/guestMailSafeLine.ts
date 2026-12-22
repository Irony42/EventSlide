import { looksLikePhoneNumber } from '../shared/phoneNumber'
import { characterCount, toSingleLine } from '../shared/plainText'
import { SAFE_LINE_MAX_CHARS } from './guestMailLimits'

/**
 * A web address, or something a mail client would turn into one: a scheme, `www.`, a domain (`a.fr`, `x.example/p`), an `@`.
 * A domain is a letter or digit, a dot and at least two letters, so "2.0" and "M. Dupont" are not one.
 */
const LOOKS_LIKE_AN_ADDRESS = /:\/\/|\bwww\.|[\p{L}\p{N}-]\.\p{L}{2,}|@/iu

/**
 * The host's own words a guest mail may repeat (spec 45, principle 3): the title and the venue's name, **on one line,
 * 80 characters at most, and `null` when they contain a web address, a domain or a phone number**. The template then says "votre
 * invitation" or leaves the venue out. The public form lets anyone give an address, and a host who signed up on their
 * own must not be able to make our relay carry a link, or a number to call, of their choosing.
 */
/**
 * The line as a mail client would read an address in it: compatibility forms folded (full-width letters, `＠`, `．`)
 * and the ideographic and half-width full stops read as a dot, so `exemple。fr` is not a way round the test.
 */
const foldForAddressTest = (line: string): string =>
  line.normalize('NFKC').replace(/[\u3002\uff0e\uff61]/gu, '.')

export const guestMailSafeLine = (text: string | null | undefined): string | null => {
  if (text === null || text === undefined) return null
  const line = toSingleLine(text)
  if (line.length === 0 || LOOKS_LIKE_AN_ADDRESS.test(foldForAddressTest(line))) return null
  if (looksLikePhoneNumber(line)) return null
  return characterCount(line) > SAFE_LINE_MAX_CHARS
    ? [...line].slice(0, SAFE_LINE_MAX_CHARS).join('').trimEnd()
    : line
}
