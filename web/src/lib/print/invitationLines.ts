import type { PrintCardInvitation } from './cardInvitation'

/**
 * The small pure pieces the packaging designs of spec 46 (Bocal, Cuvée) lay their lines out of: what the
 * card says about the day, the place and the link, taken from the invitation as the host's words are.
 */

export const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)

/** The start of the hours (« 19 h – 23 h » gives « 19 h »): the end is on the page of the invitation. */
export const startOf = (hours: string): string => hours.split(' – ')[0] ?? ''

/** An address on one line: its own line breaks become commas. */
export const oneLine = (address: string): string => address.replace(/\s*\n\s*/g, ', ')

/** The place and the address, on one line, whichever is missing. */
export const placeOf = (invitation: PrintCardInvitation): string =>
  [invitation.venue, invitation.address === null ? null : oneLine(invitation.address)]
    .filter((part) => part !== null && part !== '')
    .join(', ')

/** The readable link, without the sentence the other designs wrap it in. */
export const bareLink = (invitation: PrintCardInvitation): string =>
  invitation.link.trim().split(/\s+/u).pop() ?? invitation.link

/**
 * A title split into its occasion and the rest (Bocal's label: « Crémaillère » over « chez Inès et Malo »).
 * `occasions` is the language's own list of words, comma-separated; a title that starts with none of them,
 * or is nothing but one, is wrapped in the language's default occasion (« Fête maison »).
 */
export const splitOccasion = (
  title: string,
  occasions: string,
  fallback: string,
): readonly [string, string] => {
  const words = occasions
    .split(',')
    .map((word) => word.trim())
    .filter((word) => word !== '')
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  if (words.length > 0) {
    const found = new RegExp(`^(${words.join('|')})(?![\\p{L}])\\s*(.*)$`, 'iu').exec(title.trim())
    const rest = found?.[2]
    if (found?.[1] !== undefined && rest !== undefined && rest !== '') {
      return [capital(found[1].toLowerCase()), rest]
    }
  }
  return [fallback, title]
}
