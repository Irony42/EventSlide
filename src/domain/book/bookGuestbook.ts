import type { BookGuestbookChoice } from './bookOptionsV2'
import { BOOK_STYLE_DEFS } from './bookStyles'
import type { BookStyle } from './bookOptionsV2'

/**
 * Spec 49, D1 (PR 4): the guest book drawn as **objects**. The host picks one (postcards, letter paper, columns, index
 * cards, a pencil, the back of a print); `auto` is what the style always did. The geometry lives here, in millimetres of the
 * cut page, so that the PDF, the web preview and the proof read the same boxes (spec 47, 4.3). Pure: no pdfkit.
 *
 * Every object has a few **small** places (two postcards, four cards...) and one **solo** place that fills the page. A message
 * that would not fit a small place at the strictest body size of any style (11 pt) is put alone on a page, in the solo place:
 * the text is shrunk to the style's floor, and what is still too long flows to its own page, never cut (CLAUDE.md §9, trap 14).
 * A page holding a single message always uses the solo place, so a lone postcard fills its page.
 */

/** What the guest book is drawn as: the two historical looks and the six objects. */
export const GUESTBOOK_OBJECTS = [
  'plain',
  'gazette',
  'postcards',
  'letters',
  'columns',
  'cards',
  'pencil',
  'back',
] as const
export type GuestbookObject = (typeof GUESTBOOK_OBJECTS)[number]

/** The objects the host can choose between (everything but the two historical looks). */
export type GuestbookDrawnObject = Exclude<GuestbookObject, 'plain' | 'gazette'>

/** A box in percent of the cut page (the page is square: 210 mm on both sides). */
export interface PctBox {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

/** One place of an object: its frame (the card, the sheet), the box of the message and the box of the author line. */
export interface GuestbookPlace {
  readonly frame: PctBox
  readonly text: PctBox
  readonly author: PctBox
}

export interface GuestbookLayout {
  readonly object: GuestbookDrawnObject
  /** The heading of the first page of the guest book. */
  readonly heading: PctBox
  /** The places of a page of several messages. */
  readonly small: readonly GuestbookPlace[]
  /** The place of a page of one message. */
  readonly solo: GuestbookPlace
  /** Columns flow: the messages run in two columns of one box (`small` and `solo` are then that one place). */
  readonly flow: boolean
}

const PAGE_MM = 210
const pct = (mm: number): number => Math.round((mm / PAGE_MM) * 100 * 1000) / 1000
const box = (x: number, y: number, w: number, h: number): PctBox => ({
  x: pct(x),
  y: pct(y),
  w: pct(w),
  h: pct(h),
})
const place = (
  frame: readonly [number, number, number, number],
  text: readonly [number, number, number, number],
  author: readonly [number, number, number, number],
): GuestbookPlace => ({
  frame: box(...frame),
  text: box(...text),
  author: box(...author),
})

// No sheet goes below 192 mm: its shadow ends above the folio's line (`FOLIO_CLEAR_Y`, spec 53, P6).
const HEADING = box(15, 8, 180, 12)

const postcards = (): GuestbookLayout => ({
  object: 'postcards',
  heading: HEADING,
  flow: false,
  small: [0, 1].map((i) => {
    const y = 26 + i * 86
    return place([12, y, 186, 80], [18, y + 7, 114, 66], [140, y + 34, 50, 14])
  }),
  solo: place([12, 26, 186, 166], [22, 36, 118, 146], [148, 100, 42, 16]),
})

const letters = (): GuestbookLayout => ({
  object: 'letters',
  heading: HEADING,
  flow: false,
  small: [0, 1].map((i) => {
    const x = 12 + i * 96
    return place([x, 26, 90, 166], [x + 9, 38, 72, 136], [x + 9, 178, 72, 12])
  }),
  solo: place([40, 26, 130, 166], [54, 40, 102, 128], [54, 176, 102, 12]),
})

const cards = (): GuestbookLayout => ({
  object: 'cards',
  heading: HEADING,
  flow: false,
  small: [0, 1, 2, 3].map((i) => {
    const x = 12 + (i % 2) * 96
    const y = 26 + Math.floor(i / 2) * 86
    return place([x, y, 90, 80], [x + 6, y + 13, 78, 49], [x + 6, y + 64, 78, 12])
  }),
  solo: place([12, 26, 186, 166], [24, 48, 162, 100], [24, 154, 162, 12]),
})

const pencil = (): GuestbookLayout => ({
  object: 'pencil',
  heading: HEADING,
  flow: false,
  small: [0, 1, 2].map((i) => {
    const y = 26 + i * 57
    return place([12, y, 186, 52], [24, y + 5, 150, 34], [24, y + 40, 120, 11])
  }),
  solo: place([12, 26, 186, 166], [24, 36, 162, 120], [24, 160, 120, 12]),
})

const back = (): GuestbookLayout => ({
  object: 'back',
  heading: HEADING,
  flow: false,
  small: [0, 1, 2, 3].map((i) => {
    const x = 12 + (i % 2) * 98
    const y = 26 + Math.floor(i / 2) * 86
    return place([x, y, 88, 80], [x + 7, y + 12, 74, 50], [x + 7, y + 64, 74, 12])
  }),
  solo: place([35, 28, 140, 160], [45, 48, 120, 102], [45, 154, 120, 12]),
})

const columns = (): GuestbookLayout => {
  const one = place([12, 28, 186, 164], [15, 34, 180, 158], [15, 34, 1, 1])
  return { object: 'columns', heading: HEADING, flow: true, small: [one], solo: one }
}

const LAYOUTS: Readonly<Record<GuestbookDrawnObject, GuestbookLayout>> = {
  postcards: postcards(),
  letters: letters(),
  columns: columns(),
  cards: cards(),
  pencil: pencil(),
  back: back(),
}

/** The object a book draws its guest book as: the host's choice, else what the style always did. */
export const guestbookObjectOf = (
  style: BookStyle,
  choice: BookGuestbookChoice | undefined,
): GuestbookObject => {
  const columnsStyle = BOOK_STYLE_DEFS[style].columns
  if (choice === undefined || choice === 'auto') return columnsStyle ? 'gazette' : 'plain'
  // La Gazette already sets its letters in columns: its own look is that object.
  if (choice === 'columns' && columnsStyle) return 'gazette'
  return choice
}

/** The geometry of an object, `null` for the two historical looks (they draw from the page template as they always did). */
export const guestbookLayoutOf = (object: GuestbookObject): GuestbookLayout | null =>
  object === 'plain' || object === 'gazette' ? null : LAYOUTS[object]

/** The places of a page of `count` messages: the solo place for one, else the first `count` small places. */
export const guestbookPlacesFor = (
  layout: GuestbookLayout,
  count: number,
): readonly GuestbookPlace[] =>
  count <= 1 || layout.flow ? [layout.solo] : layout.small.slice(0, count)

/** The strictest floor of any style's body text (Magazine, 11 pt): a place sized at it holds the text in every style. */
const FLOOR_PT = 11
/** An average glyph is no wider than this share of its size (a monospaced face, the wider fallback). */
const GLYPH_WIDTH = 0.75
const LINE_HEIGHT = 1.2
const LINE_GAP_PT = 1
/** Words wrap before the end of a line: a share of the characters a full line would hold. */
const WRAP_LOSS = 0.85
const MM_PT = 72 / 25.4

/** How many characters of a message fit the box at the strictest floor, a conservative count (nothing is guessed up). */
export const placeCapacity = (text: PctBox): number => {
  const widthPt = (text.w / 100) * PAGE_MM * MM_PT
  const heightPt = (text.h / 100) * PAGE_MM * MM_PT
  const perLine = Math.floor(widthPt / (FLOOR_PT * GLYPH_WIDTH))
  const lines = Math.floor(heightPt / (FLOOR_PT * LINE_HEIGHT + LINE_GAP_PT))
  return Math.floor(perLine * lines * WRAP_LOSS)
}

/** The longest message that fits a small place; a longer one goes alone on a page. */
export const smallCapacity = (layout: GuestbookLayout): number =>
  Math.min(...layout.small.map((entry) => placeCapacity(entry.text)))

/** The messages of a columns page: the flow of two columns holds at most this many characters. */
export const COLUMNS_BUDGET = 1400
/** Columns' cost of a short message (its author line, the gap). */
export const COLUMNS_MIN_COST = 120
/** At most this many messages in the flow of a columns page. */
export const COLUMNS_PER_PAGE = 8

/**
 * The messages of each `messages` page for an object. A message too long for a small place is alone on its page; the others
 * fill the small places in order. Columns flow by character budget.
 */
export const messagePagesFor = <T extends { readonly id: string; readonly length: number }>(
  messages: readonly T[],
  layout: GuestbookLayout,
): T['id'][][] => {
  const pages: T['id'][][] = []
  let current: T['id'][] = []
  let used = 0
  const flush = (): void => {
    if (current.length > 0) pages.push(current)
    current = []
    used = 0
  }
  const capacity = layout.flow ? COLUMNS_BUDGET : smallCapacity(layout)
  for (const message of messages) {
    if (layout.flow) {
      const cost = Math.max(COLUMNS_MIN_COST, Math.min(COLUMNS_BUDGET, message.length))
      if (current.length > 0 && (current.length === COLUMNS_PER_PAGE || used + cost > capacity))
        flush()
      current.push(message.id)
      used += cost
      continue
    }
    if (message.length > capacity) {
      flush()
      pages.push([message.id])
      continue
    }
    if (current.length === layout.small.length) flush()
    current.push(message.id)
  }
  flush()
  return pages
}
