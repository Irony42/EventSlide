import type { PctBox } from './bookGuestbook'
import type { BookStyle } from './bookOptionsV2'
import { BOOK_STYLE_DEFS } from './bookStyles'

/**
 * Spec 53, P7: the **plain** guest book (and the quote page of that look). The size follows the length of the message, two
 * columns, and a message is never separated from its signature. A page with room to spare is set larger, then balanced in
 * its height; which messages it holds is the plan's choice and never changes here. One function says which size, which column and where, from
 * the heights the text measurer reports; the PDF and the web preview draw what it answers. It changes no plan: a page holds
 * the messages the plan gave it. Pure: no pdfkit.
 */

/** The height of a text set at `size` in a box `width` points wide, and the height of one of its lines (points). */
export interface PlainTextHeight {
  readonly height: number
  readonly lineHeight: number
}
export type MeasurePlainText = (
  role: 'title' | 'body' | 'authors',
  text: string,
  width: number,
  size: number,
) => PlainTextHeight

export interface PlainMessage {
  readonly text: string
  readonly author: string | null
}

export interface PlainText {
  readonly box: PctBox
  /** Points. */
  readonly size: number
  readonly lineHeight: number
}

export interface PlainItem {
  readonly text: PlainText
  readonly author: PlainText | null
  /** Souvenir only: the white note the words are taped on, its tape, and its tilt in degrees around the note's centre. */
  readonly note: { readonly frame: PctBox; readonly tape: PctBox; readonly tilt: number } | null
}

/** The photograph of the guest under a message alone on its page: its place (its own shape, so nothing is cut) and its words. */
export interface PlainPhoto {
  readonly image: PctBox
  readonly caption: PlainText
  readonly captionText: string
  /** Souvenir only: a white print taped on the kraft. */
  readonly print: NonNullable<PlainItem['note']> | null
}

/** What the layout is given of a photograph: its shape (width over height) and the line that names it. */
export interface PlainPhotoWish {
  readonly aspect: number
  readonly caption: string
}

export interface GuestbookPlainLayout {
  /** How far the messages may move up and down without meeting the heading, the foot or the photograph (percent of the page). */
  readonly slack?: { readonly up: number; readonly down: number }
  readonly heading: PlainText | null
  /** The quote page's large opening mark. */
  readonly mark: PlainText | null
  /** One per message, in the order of the page's messages. */
  readonly items: readonly PlainItem[]
  readonly align: 'left' | 'center'
  readonly photo: PlainPhoto | null
}

const PAGE_MM = 210
const PT_MM = 25.4 / 72
const MARGIN = 19
const TOP = 17.6
const BOTTOM = 187
const WIDTH = PAGE_MM - 2 * MARGIN
const GUTTER = 12.6
const COLUMN = (WIDTH - GUTTER) / 2
/** Where the words start under the heading. */
const HEADED_TOP = 42
const HEADING_PT = 32
const AUTHOR_PT = 11
const MARK_PT = 44
const ITEM_GAP = 10.5
const TIGHT_GAP = 6
const AUTHOR_GAP = 2
const SOLO_AUTHOR_GAP = 5
const NOTE_PAD_X = 6
const NOTE_PAD_Y = 5.5
const SLACK = 0.4
/** The photograph's largest box, the least height worth drawing and the air left above it. */
const PHOTO_WIDTH = 80
const PHOTO_HEIGHT = 59
const PHOTO_LEAST = 40
const PHOTO_AIR = 8
const PHOTO_FOOT = 185
const CAPTION_PT = 10
const PRINT_MARGIN = 3
/** The measure is taken a little narrow, so that a browser's wrapping never takes a line more than the box has. */
const MEASURE_WIDTH = 0.99

/** A page is set larger while its tallest column takes no more than this share of the room. */
const GROWN_FILL = 0.74
/** The largest words and signature a page grows to, in Classique's points. */
const GROWN_PT = 36
const GROWN_AUTHOR_PT = 15
/** Where the block of words stands in the room left over: a little above the middle, higher under the heading. */
const BALANCE = 0.42
const HEADED_BALANCE = 0.38

const SHORT_LENGTH = 18
const MEDIUM_LENGTH = 40
const SOLO_LONG_LENGTH = 200

/** How much larger or smaller a style's face must be set than Cormorant to read as large. */
const FACE_SCALE: Readonly<Record<BookStyle, number>> = {
  classique: 1,
  magazine: 0.8,
  souvenir: 1.3,
  noir: 0.9,
  planche: 0.85,
  gazette: 0.85,
  collection: 0.85,
  riso: 0.85,
}

/** The size a message of this length asks for in Classique, on a page of several messages and alone on it. */
export const plainSizeOf = (length: number, solo: boolean): number => {
  if (solo) return length > SOLO_LONG_LENGTH ? 20 : 28
  if (length <= SHORT_LENGTH) return 27
  return length <= MEDIUM_LENGTH ? 22 : 16
}

const pct = (mm: number): number => Math.round((mm / PAGE_MM) * 100 * 1000) / 1000
const box = (x: number, y: number, w: number, h: number): PctBox => ({
  x: pct(x),
  y: pct(y),
  w: pct(w),
  h: pct(h),
})
const half = (size: number): number => Math.round(size * 2) / 2
const sizeAt = (base: number, scale: number, floor: number): number =>
  Math.max(floor, half(base * scale))

/** A block of words (message and signature) set at one scale, measured, not yet placed. */
interface Block {
  readonly size: number
  readonly authorSize: number
  readonly textHeight: number
  readonly textLine: number
  readonly authorHeight: number
  readonly authorLine: number
  /** The whole height, the note's padding included (mm). */
  readonly height: number
}

interface Setting {
  readonly style: BookStyle
  readonly measure: MeasurePlainText
  readonly scale: number
  readonly solo: boolean
  readonly noted: boolean
}

/**
 * `asked`, or the size at which the longest word of the message holds on one line. It lowers **this message only**: one long
 * German word does not shrink the rest of the page. A word no size can hold (a pasted link) wraps at the size asked.
 */
const wordSizeOf = (
  text: string,
  widthPt: number,
  asked: number,
  floor: number,
  measure: MeasurePlainText,
): number => {
  const longest = text
    .split(/\s+/)
    .reduce((a, b) => (Array.from(b).length > Array.from(a).length ? b : a), '')
  for (let size = asked; ; size = Math.max(floor, size - 0.5)) {
    const word = measure('body', longest, widthPt, size)
    if (word.height <= word.lineHeight * 1.5) return size
    if (size <= floor) return asked
  }
}

/**
 * The signature's size. It grows with the words only while it holds on one line: a long name then stays at the size it had,
 * where the PDF and the preview break it (or not) as before.
 */
const signatureOf = (
  author: string | null,
  widthPt: number,
  face: number,
  floor: number,
  { measure, scale }: Setting,
): { size: number; measured: PlainTextHeight | null } => {
  const at = (points: number): number => sizeAt(points * face, 1, floor)
  let size = at(Math.min(AUTHOR_PT * scale, Math.max(AUTHOR_PT, GROWN_AUTHOR_PT)))
  if (author === null) return { size, measured: null }
  const unGrown = at(AUTHOR_PT * Math.min(1, scale))
  let measured = measure('authors', author, widthPt, size)
  while (size > unGrown && measured.height > measured.lineHeight * 1.5) {
    size = Math.max(unGrown, size - 0.5)
    measured = measure('authors', author, widthPt, size)
  }
  return { size, measured }
}

const blockOf = (message: PlainMessage, width: number, setting: Setting): Block => {
  const { style, measure, scale, solo, noted } = setting
  const floor = BOOK_STYLE_DEFS[style].minBodySize
  const face = FACE_SCALE[style]
  const plain = plainSizeOf(Array.from(message.text).length, solo)
  // Growing stops at a size; shrinking has only the floor.
  const asked = sizeAt(Math.min(plain * scale, Math.max(plain, GROWN_PT)) * face, 1, floor)
  const widthPt = (width / PT_MM) * MEASURE_WIDTH
  const size = wordSizeOf(message.text, widthPt, asked, floor, measure)
  const text = measure('body', message.text, widthPt, size)
  const signature = signatureOf(message.author, widthPt, face, floor, setting)
  const { size: authorSize, measured: author } = signature
  const textHeight = text.height * PT_MM + SLACK
  const authorHeight = author === null ? 0 : author.height * PT_MM + SLACK
  const gap = author === null ? 0 : solo ? SOLO_AUTHOR_GAP : AUTHOR_GAP
  const pad = noted ? 2 * NOTE_PAD_Y : 0
  return {
    size,
    authorSize,
    textHeight,
    textLine: text.lineHeight,
    authorHeight,
    authorLine: author?.lineHeight ?? 0,
    height: textHeight + gap + authorHeight + pad,
  }
}

const itemAt = (
  block: Block,
  x: number,
  y: number,
  width: number,
  setting: Setting,
  index: number,
): PlainItem => {
  const { solo, noted } = setting
  const inX = noted ? x + NOTE_PAD_X : x
  const inW = noted ? width - 2 * NOTE_PAD_X : width
  const inY = noted ? y + NOTE_PAD_Y : y
  const authorY = inY + block.textHeight + (solo ? SOLO_AUTHOR_GAP : AUTHOR_GAP)
  return {
    text: {
      box: box(inX, inY, inW, block.textHeight),
      size: block.size,
      lineHeight: block.textLine,
    },
    author:
      block.authorHeight === 0
        ? null
        : {
            box: box(inX, authorY, inW, block.authorHeight),
            size: block.authorSize,
            lineHeight: block.authorLine,
          },
    note: noted
      ? {
          frame: box(x, y, width, block.height),
          tape: box(x + width / 2 - 12, y - 2.5, 24, 5),
          tilt: index % 2 === 0 ? -1 : 1,
        }
      : null,
  }
}

const stackHeight = (blocks: readonly Block[], gap: number): number =>
  blocks.reduce((sum, b) => sum + b.height, 0) + Math.max(0, blocks.length - 1) * gap

/** Where the second column starts: the reading order is kept and the taller column is as short as it can be. */
const splitAt = (blocks: readonly Block[], gap: number): number => {
  let best = 1
  let bestHeight = Infinity
  for (let at = 1; at < blocks.length; at += 1) {
    const height = Math.max(
      stackHeight(blocks.slice(0, at), gap),
      stackHeight(blocks.slice(at), gap),
    )
    if (height <= bestHeight) {
      best = at
      bestHeight = height
    }
  }
  return best
}

const headingOf = (heading: string, style: BookStyle, measure: MeasurePlainText): PlainText => {
  let size = half(HEADING_PT * FACE_SCALE[style])
  const widthPt = (WIDTH / PT_MM) * MEASURE_WIDTH
  let measured = measure('title', heading, widthPt, size)
  while (measured.height > measured.lineHeight * 1.5 && size > 14) {
    size -= 0.5
    measured = measure('title', heading, widthPt, size)
  }
  return {
    box: box(MARGIN, TOP, WIDTH, measured.height * PT_MM + SLACK),
    size,
    lineHeight: measured.lineHeight,
  }
}

/** Under `textBottom`, at the foot of the page: `null` when the words took the place. */
const photoUnder = (
  wish: PlainPhotoWish,
  textBottom: number,
  style: BookStyle,
  measure: MeasurePlainText,
  noted: boolean,
): PlainPhoto | null => {
  const margin = noted ? PRINT_MARGIN : 0
  const height = Math.min(
    PHOTO_HEIGHT,
    PHOTO_WIDTH / wish.aspect,
    PHOTO_FOOT - textBottom - PHOTO_AIR - 2 * margin,
  )
  if (height < Math.min(PHOTO_LEAST, PHOTO_WIDTH / wish.aspect)) return null
  const width = height * wish.aspect
  const x = MARGIN + margin
  const y = PHOTO_FOOT - margin - height
  const size = sizeAt(CAPTION_PT * FACE_SCALE[style], 1, BOOK_STYLE_DEFS[style].minBodySize)
  const captionX = MARGIN + width + 2 * margin + 5
  const captionWidth = PAGE_MM - MARGIN - captionX
  const measured = measure('body', wish.caption, (captionWidth / PT_MM) * MEASURE_WIDTH, size)
  const captionHeight = measured.height * PT_MM + SLACK
  return {
    image: box(x, y, width, height),
    caption: {
      box: box(captionX, PHOTO_FOOT - captionHeight, captionWidth, captionHeight),
      size,
      lineHeight: measured.lineHeight,
    },
    captionText: wish.caption,
    print: noted
      ? {
          frame: box(MARGIN, y - margin, width + 2 * margin, height + 2 * margin),
          tape: box(MARGIN + width / 2 + margin - 12, y - margin - 2.5, 24, 5),
          tilt: -2,
        }
      : null,
  }
}

/** Every size rises together on a page with room to spare. */
const GROWN_SCALES: readonly number[] = Array.from({ length: 10 }, (_, i) => 1.5 - i * 0.05)

/** Every size drops together, down to the style's floor, until the page holds its words. */
const SCALES: readonly number[] = Array.from({ length: 16 }, (_, i) => 1 - i * 0.05)

/**
 * A `messages` page: one message alone on a wide measure, else two columns. `heading` is the guest book's title on its first
 * page. Souvenir tapes each message on a white note. A message alone on its page also has the photograph of `wish`, unless
 * its words take the place.
 */
export const layoutPlainMessages = (
  style: BookStyle,
  messages: readonly PlainMessage[],
  heading: string | null,
  measure: MeasurePlainText,
  wish: PlainPhotoWish | null = null,
): GuestbookPlainLayout => {
  const solo = messages.length <= 1
  const noted = BOOK_STYLE_DEFS[style].mount === 'polaroid'
  const top = heading === null && !solo ? TOP : HEADED_TOP
  const room = BOTTOM - top
  const headed = heading === null ? null : headingOf(heading, style, measure)
  const width = solo ? (noted ? 160 : WIDTH) : COLUMN
  const set = (scale: number, gap: number) => {
    const setting: Setting = { style, measure, scale, solo, noted }
    const inner = noted ? width - 2 * NOTE_PAD_X : width
    const blocks = messages.map((message) => blockOf(message, inner, setting))
    const at = solo ? blocks.length : splitAt(blocks, gap)
    const tallest = Math.max(
      stackHeight(blocks.slice(0, at), gap),
      stackHeight(blocks.slice(at), gap),
    )
    return { setting, blocks, at, gap, tallest, fits: tallest <= room }
  }
  // Under a message alone, its guest's photograph keeps its full size: the words grow only above it.
  const photoRoom =
    solo && wish !== null
      ? PHOTO_FOOT -
        Math.min(PHOTO_HEIGHT, PHOTO_WIDTH / wish.aspect) -
        PHOTO_AIR -
        (noted ? 2 * PRINT_MARGIN : 0) -
        top
      : room
  const grown = GROWN_SCALES.map((scale) => set(scale, ITEM_GAP)).find(
    (candidate) => candidate.tallest <= Math.min(room * GROWN_FILL, photoRoom),
  )
  let chosen = grown ?? set(1, ITEM_GAP)
  for (const scale of SCALES) {
    if (chosen.fits) break
    chosen = set(scale, ITEM_GAP)
  }
  if (!chosen.fits) chosen = set(SCALES.at(-1)!, TIGHT_GAP)
  const { setting, blocks, at, gap, tallest } = chosen
  const only = solo ? blocks[0] : undefined
  const photo =
    wish === null || only === undefined
      ? null
      : photoUnder(wish, top + only.height, style, measure, noted)
  // The words are balanced in the room left: down to the foot, or down to the photograph under them.
  const from = heading === null && photo === null ? TOP : top
  const to =
    photo === null ? BOTTOM : (photo.print?.frame ?? photo.image).y * (PAGE_MM / 100) - PHOTO_AIR
  const spare = Math.max(0, to - from - tallest)
  const start = from + spare * (heading === null ? BALANCE : HEADED_BALANCE)
  let y = start
  const items = blocks.map((block, index) => {
    if (index === at) y = start
    const x = MARGIN + (index < at ? 0 : COLUMN + GUTTER)
    const item = itemAt(block, x, y, width, setting, index)
    y += block.height + gap
    return item
  })
  return {
    heading: headed,
    mark: null,
    items,
    align: 'left',
    photo,
    slack: { up: pct(Math.max(0, start - from)), down: pct(Math.max(0, to - tallest - start)) },
  }
}

const topOf = (item: PlainItem): number => item.note?.frame.y ?? item.text.box.y

const lower = (box_: PctBox, by: number): PctBox => ({ ...box_, y: box_.y + by })

const moved = (layout: GuestbookPlainLayout, by: number): GuestbookPlainLayout => ({
  ...layout,
  items: layout.items.map(({ text, author, note }) => ({
    text: { ...text, box: lower(text.box, by) },
    author: author === null ? null : { ...author, box: lower(author.box, by) },
    note:
      note === null ? null : { ...note, frame: lower(note.frame, by), tape: lower(note.tape, by) },
  })),
})

/**
 * Two facing pages of messages start at the same height, the higher of their two where both have the room. Only the
 * messages move: the sizes, the columns and which page holds what stay.
 */
export const sharedFirstLine = (
  left: GuestbookPlainLayout,
  right: GuestbookPlainLayout,
): readonly [GuestbookPlainLayout, GuestbookPlainLayout] => {
  const a = left.items[0]
  const b = right.items[0]
  if (a === undefined || b === undefined) return [left, right]
  const least = Math.max(topOf(a) - left.slack!.up, topOf(b) - right.slack!.up)
  const most = Math.min(topOf(a) + left.slack!.down, topOf(b) + right.slack!.down)
  if (least > most) return [left, right]
  const top = Math.min(most, Math.max(least, Math.min(topOf(a), topOf(b))))
  return [moved(left, top - topOf(a)), moved(right, top - topOf(b))]
}

const QUOTE_WIDTH = 150
const QUOTE_MIDDLE = 105
const QUOTE_TOP = 45

/** The quote page of the plain look: the words large in the middle of the page, smaller when the message is long. */
export const layoutPlainQuote = (
  style: BookStyle,
  message: PlainMessage,
  measure: MeasurePlainText,
): GuestbookPlainLayout => {
  const room = BOTTOM - QUOTE_TOP
  let chosen: { block: Block; setting: Setting } | null = null
  for (const scale of SCALES) {
    const setting: Setting = { style, measure, scale, solo: true, noted: false }
    const block = blockOf(message, QUOTE_WIDTH, setting)
    chosen = { block, setting }
    if (block.height <= room) break
  }
  const { block, setting } = chosen!
  const y = Math.max(QUOTE_TOP, QUOTE_MIDDLE - block.height / 2)
  const markSize = half(MARK_PT * FACE_SCALE[style])
  const mark = measure('title', '“', (QUOTE_WIDTH / PT_MM) * MEASURE_WIDTH, markSize)
  const markHeight = mark.height * PT_MM + SLACK
  return {
    heading: null,
    mark: {
      box: box((PAGE_MM - QUOTE_WIDTH) / 2, y - markHeight, QUOTE_WIDTH, markHeight),
      size: markSize,
      lineHeight: mark.lineHeight,
    },
    items: [itemAt(block, (PAGE_MM - QUOTE_WIDTH) / 2, y, QUOTE_WIDTH, setting, 0)],
    align: 'center',
    photo: null,
  }
}
