/**
 * The big figure of the Grille card (spec 46 §5.5): a number, or one letter, set so large that the
 * right edge of the card cuts it, while its last sign stays readable. Pure: the width of the text
 * is measured by the caller (an SVG `getBBox`), because only the browser knows it.
 */

import { coupleOf, isOccasionWord } from '../initials'

/** Little words that never give their initial to the figure. */
const LITTLE = new Set([
  'le',
  'la',
  'les',
  'l',
  'de',
  'du',
  'des',
  'd',
  'et',
  'un',
  'une',
  'chez',
  'pour',
  'au',
  'aux',
  'à',
  'the',
  'of',
  'and',
])

/** The most signs the figure shows: a longer number would not read as one at that size. */
const MAX_SIGNS = 4

/**
 * What the figure says: the first number of the title ("Les 40 ans de Léa" gives "40"), else the first
 * person of a couple (`coupleOf`), else the first letter of its first word that is not a little word nor
 * the word for the day, else a star.
 */
export const digitOf = (title: string): string => {
  const number = /[0-9]+/.exec(title)
  if (number !== null) return number[0].slice(0, MAX_SIGNS)
  const couple = coupleOf(title)
  if (couple !== null) return couple[0]
  const meaningful = title
    .split(/[\s&,'’]+/)
    .filter((candidate) => /\p{L}/u.test(candidate) && !LITTLE.has(candidate.toLowerCase()))
  const word = meaningful.find((candidate) => !isOccasionWord(candidate)) ?? meaningful[0]
  const letter = word?.replace(/[^\p{L}]/gu, '').charAt(0)
  return letter === undefined || letter === '' ? '★' : letter.toUpperCase()
}

/**
 * Font size of the figure in the card's drawing units (a 90.4-wide, 131.8-high box): 88 for one
 * sign, 78 for two, then `max(46, 172 / n)`, so the figure is 63 units tall at most and stays above
 * the QR.
 */
export const digitSize = (signs: number): number =>
  signs <= 1 ? 88 : signs === 2 ? 78 : Math.max(46, 172 / signs)

/** Baseline of the figure: 28 units plus the cap height of Inter Tight (0.727 em). */
export const digitBaseline = (size: number): number => 28 + 0.727 * size

/** Right edge of the drawing the figure is set against. */
const RIGHT_EDGE = 90.4

/**
 * Left edge `x` of the figure, given the measured width of its text. A number is pushed past the
 * right edge by a share of its last sign (25 % of one sign of several, 14 % of a lone sign: the last
 * sign keeps 75 % to 86 % of itself in view); a letter sits inside the edge. Never left of 8.
 */
export const digitX = (width: number, signs: number, isNumber: boolean): number => {
  const cut = isNumber ? (signs === 1 ? 0.14 : 0.25) : 0
  return Math.max(8, RIGHT_EDGE - width + cut * (width / signs) - (cut === 0 ? 1.5 : 0))
}
