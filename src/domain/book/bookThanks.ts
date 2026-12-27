import type { EventLanguage } from '../events/eventLanguage'
import type { BookStyleDef } from './bookStyles'
import type { BoxMm } from './bookTextBoxes'
import { ENDING_TEXTS } from './bookEndingTexts'

/**
 * The names of the thanks page (spec 53, P8): first names in the order of the book's language, no count beside them
 * (Pierre, 23/12: the counts of 3.x read as a ranking), and the guests it cannot name said last. The lines are laid out
 * here, for the PDF and for the preview alike: a name is never broken, the list first shrinks, then takes columns.
 */

export const sortedNames = (names: readonly string[], language: EventLanguage): string[] => {
  const collator = new Intl.Collator(language, { sensitivity: 'base' })
  // Two names that differ by case or accent only keep one order, whatever the order they arrived in.
  return [...names].sort((a, b) => collator.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0))
}

/** The list as it is said: the sorted names, then how many others there were. Empty when no name is shown at all. */
export const thankedItems = (
  names: readonly string[],
  photographers: number,
  language: EventLanguage,
): string[] => {
  if (names.length === 0) return []
  const others = photographers - names.length
  return [
    ...sortedNames(names, language),
    ...(others > 0 ? [ENDING_TEXTS[language].others(others)] : []),
  ]
}

/**
 * What a line of the running list is made of: each name with its comma, and the "and" before the last one as a word of
 * its own. A token is never broken.
 */
const sentenceTokens = (items: readonly string[], language: EventLanguage): string[] => {
  const format = new Intl.ListFormat(language, { style: 'long', type: 'conjunction' })
  const tokens: string[] = []
  // The elements are placed by rank: a name that holds a comma or an "and" is still one token.
  let next = 0
  for (const part of format.formatToParts(items.map((_, i) => String(i)))) {
    if (part.type === 'element') {
      tokens.push(items[next++]!)
      continue
    }
    const [stuck = '', ...words] = part.value.split(' ')
    if (stuck !== '') tokens[tokens.length - 1] += stuck
    tokens.push(...words.filter((word) => word !== ''))
  }
  return tokens
}

/** Where a style's list goes, and how large it may be. */
export interface ThanksSpec {
  readonly box: BoxMm
  /** Points: the size of a short list, and the floor a long one stops at before it takes columns below it. */
  readonly max: number
  readonly min: number
  readonly align: 'left' | 'center'
  /** La Gazette sets one name per line, in columns. */
  readonly stacked: boolean
}

/** The heading of the plain thanks page, set on the left like the list (the other styles keep their own). */
export const THANKS_HEADING = { box: { x: 19, y: 18, w: 172, h: 26 }, size: 28, floor: 12 } as const

const pct = (x: number, y: number, w: number, h: number): BoxMm => ({
  x: x * 2.1,
  y: y * 2.1,
  w: w * 2.1,
  h: h * 2.1,
})

type ThanksLook = Pick<BookStyleDef, 'mount' | 'completionPage' | 'ours' | 'minBodySize'>

export const thanksSpecOf = (style: ThanksLook): ThanksSpec => {
  const spec: ThanksSpec =
    style.mount === 'duotone'
      ? { box: { x: 14, y: 116, w: 182, h: 74 }, max: 20, min: 9, align: 'left', stacked: false }
      : style.completionPage
        ? { box: pct(13, 45, 74, 44), max: 18, min: 9, align: 'center', stacked: false }
        : style.ours === true
          ? {
              box: { x: 12.6, y: 64, w: 184.8, h: 84 },
              max: 12,
              min: 7,
              align: 'left',
              stacked: true,
            }
          : {
              box: { x: 19, y: 50, w: 172, h: 120 },
              max: 28,
              min: 7,
              align: 'left',
              stacked: false,
            }
  return {
    ...spec,
    max: Math.max(spec.max, style.minBodySize),
    min: Math.max(spec.min, style.minBodySize),
  }
}

export interface ThanksLine extends BoxMm {
  readonly text: string
}

export interface ThanksLayout {
  /** Points. */
  readonly size: number
  readonly columns: number
  readonly lines: readonly ThanksLine[]
}

/** The width, in points, of a line set at a size: the face's own measure. */
export type WidthAt = (text: string, size: number) => number

const PT_PER_MM = 72 / 25.4
const GUTTER_MM = 8
const MAX_COLUMNS = 5
const LEADING = 1.25
const LINE_BOX = 1.6
/** La Gazette's names are a little further apart. */
const STACK_GAP = 3

/** The tokens filled into lines no wider than `width`; `null` when one token alone is wider. */
const fill = (
  tokens: readonly string[],
  width: number,
  size: number,
  widthAt: WidthAt,
): string[] | null => {
  const lines: string[] = []
  for (const token of tokens) {
    const joined = lines.length === 0 ? token : `${lines[lines.length - 1]} ${token}`
    if (lines.length > 0 && widthAt(joined, size) <= width) lines[lines.length - 1] = joined
    else if (widthAt(token, size) <= width) lines.push(token)
    else return null
  }
  return lines
}

const attempt = (
  tokens: readonly string[],
  spec: ThanksSpec,
  size: number,
  columns: number,
  widthAt: WidthAt,
): ThanksLayout | null => {
  const column = (spec.box.w - GUTTER_MM * (columns - 1)) / columns
  const width = column * PT_PER_MM
  const lines = spec.stacked
    ? tokens.every((token) => widthAt(token, size) <= width)
      ? [...tokens]
      : null
    : fill(tokens, width, size, widthAt)
  if (lines === null) return null
  const gap = spec.stacked ? STACK_GAP : 0
  const step = size * LEADING + gap
  const rows = Math.ceil(lines.length / columns)
  if (rows * step - gap > spec.box.h * PT_PER_MM) return null
  return {
    size,
    columns,
    lines: lines.map((text, i) => ({
      text,
      x: spec.box.x + Math.floor(i / rows) * (column + GUTTER_MM),
      y: spec.box.y + ((i % rows) * step) / PT_PER_MM,
      w: column,
      // Room for any face's own line height; the step between lines is LEADING.
      h: (size * LINE_BOX) / PT_PER_MM,
    })),
  }
}

/** `from` down to `to` in half points. */
const down = (from: number, to: number): number[] =>
  Array.from({ length: Math.max(0, Math.floor((from - to) * 2) + 1) }, (_, i) => from - i / 2)

type Try = readonly [size: number, columns: number]

const everyColumns = (sizes: readonly number[], from = 1): Try[] =>
  Array.from({ length: MAX_COLUMNS - from + 1 }, (_, i) => from + i).flatMap((columns) =>
    sizes.map((size): Try => [size, columns]),
  )

/** The running list: one column as it shrinks, then two, then more at the floor, then under the floor. */
const flowTries = (spec: ThanksSpec): Try[] => {
  const middle = Math.max(spec.min, Math.round(spec.max / 2))
  return [
    ...down(spec.max, middle).map((size): Try => [size, 1]),
    ...down(middle, spec.min).map((size): Try => [size, 2]),
    ...everyColumns([spec.min], 3),
    // Hundreds of guests: under the floor rather than a name cut or left out.
    ...down(spec.min - 0.5, 0.5).flatMap((size) => everyColumns([size])),
  ]
}

const firstThatHolds = (
  tokens: readonly string[],
  spec: ThanksSpec,
  tries: readonly Try[],
  widthAt: WidthAt,
): ThanksLayout | null => {
  for (const [size, columns] of tries) {
    const laid = attempt(tokens, spec, size, columns, widthAt)
    if (laid !== null) return laid
  }
  return null
}

export const layoutThanks = (
  items: readonly string[],
  language: EventLanguage,
  spec: ThanksSpec,
  widthAt: WidthAt,
): ThanksLayout => {
  const none = { size: spec.max, columns: 1, lines: [] }
  if (items.length === 0) return none
  // La Gazette's columns take three to five names across, two or one when the names are too long for that; past its
  // floor, the list runs as a sentence like the others.
  const sizes = down(spec.max, spec.min)
  const narrow = [2, 1].flatMap((columns) => sizes.map((size): Try => [size, columns]))
  const stacked = spec.stacked
    ? firstThatHolds(items, spec, [...everyColumns(sizes, 3), ...narrow], widthAt)
    : null
  if (stacked !== null) return stacked
  const flowing = { ...spec, stacked: false }
  return (
    firstThatHolds(sentenceTokens(items, language), flowing, flowTries(flowing), widthAt) ?? none
  )
}
