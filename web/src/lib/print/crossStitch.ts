/**
 * The word cross-stitched on the Marché menu (spec 52 §4): a 5 x 7 pixel font, one cross per lit
 * pixel. Pure: the layout is a list of crosses and the SVG path they make, so a test states which
 * letters are drawn and the face only draws the path.
 *
 * The word is the print language's own (`printKit.tableKit.marche.stitchedMenu`): « MENU », « MENÜ »
 * in German, « MENÚ » in Spanish, « MENÙ » in Italian. A capital with an accent is its letter in the
 * 5 x 7 grid plus the accent in two rows above, so a word with none stays seven rows tall.
 */

export const GLYPH_COLUMNS = 5
export const GLYPH_ROWS = 7
/** The blank column between two letters. */
export const GLYPH_GAP = 1
/** The rows an accent takes above the capital. */
export const ACCENT_ROWS = 2

/** The capitals, A to Z: one string of five pixels per row, `1` is a cross. */
const LETTERS: Readonly<Record<string, readonly string[]>> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '10101', '01010'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
}

/** The accents drawn above a capital, by their Unicode combining mark. */
const ACCENTS: Readonly<Record<string, readonly string[]>> = {
  '\u0300': ['01000', '00100'], // grave
  '\u0301': ['00010', '00100'], // acute
  '\u0302': ['00100', '01010'], // circumflex
  '\u0303': ['01010', '10100'], // tilde
  '\u0308': ['00000', '01010'], // diaeresis
}

interface Glyph {
  readonly rows: readonly string[]
  readonly accent: readonly string[] | null
}

const glyphOf = (character: string): Glyph | null => {
  const [base = '', mark] = [...character.toUpperCase().normalize('NFD')]
  const rows = LETTERS[base]
  if (rows === undefined) return null
  if (mark === undefined) return { rows, accent: null }
  const accent = ACCENTS[mark]
  return accent === undefined ? null : { rows, accent }
}

/** The letters of the word that have no drawing (a space is a gap, not a letter). */
export const undrawnLetters = (word: string): readonly string[] =>
  [...word].filter((character) => character !== ' ' && glyphOf(character) === null)

export interface StitchCross {
  readonly column: number
  readonly row: number
}

export interface StitchLayout {
  /** Pixels across, the gaps included. */
  readonly columns: number
  /** Pixels down, the accent rows included. */
  readonly rows: number
  readonly crosses: readonly StitchCross[]
}

/**
 * Where each cross of the word goes. A letter with no drawing leaves a blank, so the word keeps its
 * length rather than losing a letter silently (`undrawnLetters` is what a test checks).
 */
export const stitchLayout = (word: string): StitchLayout => {
  const characters = [...word]
  const glyphs = characters.map(glyphOf)
  const accented = glyphs.some((glyph) => glyph?.accent != null)
  const top = accented ? ACCENT_ROWS : 0
  const crosses: StitchCross[] = []
  glyphs.forEach((glyph, at) => {
    if (glyph === null) return
    const left = at * (GLYPH_COLUMNS + GLYPH_GAP)
    glyph.accent?.forEach((line, y) => lit(line, left, y, crosses))
    glyph.rows.forEach((line, y) => lit(line, left, top + y, crosses))
  })
  return {
    columns: Math.max(0, characters.length * (GLYPH_COLUMNS + GLYPH_GAP) - GLYPH_GAP),
    rows: top + GLYPH_ROWS,
    crosses,
  }
}

const lit = (line: string, left: number, row: number, into: StitchCross[]): void => {
  for (let x = 0; x < line.length; x++) {
    if (line[x] === '1') into.push({ column: left + x, row })
  }
}

/** Two diagonal stitches per cross, inset a little from the pixel's corners. */
export const stitchPath = (layout: StitchLayout): string =>
  layout.crosses
    .map(({ column, row }) => {
      const [x0, x1, y0, y1] = [column + 0.15, column + 0.85, row + 0.15, row + 0.85]
      return `M${x0} ${y0}L${x1} ${y1}M${x1} ${y0}L${x0} ${y1}`
    })
    .join('')
