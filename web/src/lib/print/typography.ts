import type { ReactNode } from 'react'
import { createElement, Fragment } from 'react'

/**
 * Typography of the printed designs of spec 46 (§4.2.5): a compound name is never broken at its
 * hyphen, and French punctuation keeps its non-breaking space. Pure and DOM-free; the text is
 * the host's own, printed as written: these functions only change how it may be wrapped, never
 * what is stored.
 */

const NBSP = '\u00a0'

/** The words of a text that contain a hyphen between two letters, kept whole. */
const COMPOUND_WORD = /[\p{L}\p{M}]+(?:-[\p{L}\p{M}]+)+/gu

/**
 * A text cut into its plain stretches and its compound names: `{ nb: false }` for text a line may
 * break in, `{ nb: true }` for a name the stylesheet sets in `white-space: nowrap` (`span.nb`).
 * **No character is injected**: the text read back from the pieces is the text given.
 */
export interface Piece {
  readonly text: string
  readonly nb: boolean
}

export const compoundPieces = (text: string): readonly Piece[] => {
  const pieces: Piece[] = []
  let last = 0
  for (const found of text.matchAll(COMPOUND_WORD)) {
    const at = found.index
    if (at > last) pieces.push({ text: text.slice(last, at), nb: false })
    pieces.push({ text: found[0], nb: true })
    last = at + found[0].length
  }
  if (last < text.length) pieces.push({ text: text.slice(last), nb: false })
  return pieces
}

/**
 * The same text as React nodes: each compound name in a `span.nb` (class given by the caller, since
 * a CSS module renames it). A text without a compound name is returned as a string.
 */
export const keepCompounds = (text: string, nbClass: string | undefined): ReactNode => {
  const pieces = compoundPieces(text)
  if (!pieces.some((piece) => piece.nb)) return text
  return createElement(
    Fragment,
    null,
    ...pieces.map((piece, index) =>
      piece.nb ? createElement('span', { key: index, className: nbClass }, piece.text) : piece.text,
    ),
  )
}

/** Languages whose typography puts a space before `: ; ! ?` and inside « »: French only. */
const isFrench = (lang: string): boolean => lang.toLowerCase().split('-')[0] === 'fr'

/**
 * French spacing, **only when the card's language is French**: a no-break space before `: ; ! ?`
 * and `»`, after `«`, and between a number and `h`, `mm`, `cm`, `%` or `ans`. Another language
 * gets its text back unchanged (an English "Hello !" is not a French one). A space already
 * non-breaking is left as it is; a text with nothing to change is returned untouched.
 */
export const frenchSpaces = (text: string, lang: string): string => {
  if (!isFrench(lang) || text === '') return text
  return text
    .replace(/[ \u202f]+(?=[:;!?»])/g, NBSP)
    .replace(/«[ \u202f]+/g, `«${NBSP}`)
    .replace(/(\d) (?=(?:h|mm|cm|%|ans)(?![\p{L}]))/gu, `$1${NBSP}`)
}

/** Both at once, in the order the designs apply them: spacing first, then compound names. */
export const setText = (text: string, lang: string, nbClass: string | undefined): ReactNode =>
  keepCompounds(frenchSpaces(text, lang), nbClass)
