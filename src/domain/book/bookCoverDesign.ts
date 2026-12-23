import type { BookStyleDef } from './bookStyles'
import { BOOK_STYLE_DEFS } from './bookStyles'

/**
 * Spec 53, P11: where the covers that changed put their things, in percent of the cut page. The PDF and the preview both read
 * this. It applies to the style's **own** cover only: a cover the host picked through the option keeps its old drawing.
 */

export interface CoverBox {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

/**
 * A front cover whose title, rule and date are one block: it starts at the top of `title`, and each follows what is above it,
 * so a long title never meets the photograph or the date.
 */
export interface FrontCoverLayout {
  readonly kind: 'classic' | 'noir' | 'planche'
  /** The cover photograph; `null` on the roll of film, whose photographs are its frames. */
  readonly photo: CoverBox | null
  readonly title: CoverBox
  readonly titleSize: number
  readonly titleMin: number
  readonly subtitleSize: number
  readonly subtitleMin: number
  /** The strips and the frames of the roll of film, row after row; empty on the other covers. */
  readonly strips: readonly CoverBox[]
  readonly frames: readonly CoverBox[]
}

/** The back cover of the printer version with its photograph, and where the text it displaces goes. */
export interface BackCoverLayout {
  readonly photo: CoverBox
  /** The title of the back (the plain, cloth, film and flat covers); `null` where the back keeps its own. */
  readonly title: CoverBox | null
  /** Gazette: the table of contents, narrowed. Riso: the date, narrowed. */
  readonly aside: CoverBox | null
}

/** Millimetres of the 210 mm page, in percent. */
const mm = (x: number, y: number, w: number, h: number): CoverBox => ({
  x: (x / 210) * 100,
  y: (y / 210) * 100,
  w: (w / 210) * 100,
  h: (h / 210) * 100,
})

export const FRAMES_PER_STRIP = 4
const STRIPS = 3
export const ROLL_FRAMES = STRIPS * FRAMES_PER_STRIP

/** The strips run edge to edge (spec 53 mock-up): 43 mm high, frames of 47 x 32 mm, 6.3 mm from the cut. */
const STRIP_TOP = [10.5, 58.8, 107.1] as const
const STRIP_HEIGHT = 43
const FRAME_SIDE = 6.3
const FRAME_GAP = 2.94
const FRAME_PAD = 5.45
const FRAME_WIDTH = (210 - 2 * FRAME_SIDE - (FRAMES_PER_STRIP - 1) * FRAME_GAP) / FRAMES_PER_STRIP

const ROLL_STRIPS: readonly CoverBox[] = STRIP_TOP.map((y) => mm(0, y, 210, STRIP_HEIGHT))
const ROLL_BOXES: readonly CoverBox[] = STRIP_TOP.flatMap((y) =>
  Array.from({ length: FRAMES_PER_STRIP }, (_, column) =>
    mm(
      FRAME_SIDE + column * (FRAME_WIDTH + FRAME_GAP),
      y + FRAME_PAD,
      FRAME_WIDTH,
      STRIP_HEIGHT - 2 * FRAME_PAD,
    ),
  ),
)

const TITLE_SIZES = { titleSize: 51, titleMin: 14, subtitleSize: 16, subtitleMin: 9 } as const

const FRONT: Readonly<Record<'classique' | 'noir' | 'planche', FrontCoverLayout>> = {
  classique: {
    kind: 'classic',
    photo: { x: 9, y: 9, w: 82, h: 60 },
    title: { x: 9, y: 72, w: 82, h: 15 },
    ...TITLE_SIZES,
    strips: [],
    frames: [],
  },
  noir: {
    kind: 'noir',
    photo: { x: 16.5, y: 14, w: 67, h: 45.5 },
    title: { x: 8, y: 66, w: 84, h: 16 },
    ...TITLE_SIZES,
    strips: [],
    frames: [],
  },
  planche: {
    kind: 'planche',
    photo: null,
    title: { x: 5, y: 75, w: 90, h: 14 },
    ...TITLE_SIZES,
    titleSize: 54,
    strips: ROLL_STRIPS,
    frames: ROLL_BOXES,
  },
}

type Style = Pick<BookStyleDef, 'id' | 'cover'>

/** Whether the cover drawn is the style's own, not one the host picked over it. */
const isOwnCover = (style: Style): boolean => style.cover === BOOK_STYLE_DEFS[style.id].cover

export const frontCoverLayoutOf = (style: Style): FrontCoverLayout | null =>
  isOwnCover(style) && (style.id === 'classique' || style.id === 'noir' || style.id === 'planche')
    ? FRONT[style.id]
    : null

const PLAIN_BACK: BackCoverLayout = {
  photo: mm(55, 14, 100, 70),
  // Three lines of an 80-character title in capitals, and the date still ends above the logo (130 mm).
  title: mm(31.5, 89, 147, 24),
  aside: null,
}

/** `null` when the back stays as it was: a cover the host picked. */
export const backCoverLayoutOf = (style: Style): BackCoverLayout | null => {
  if (!isOwnCover(style)) return null
  if (style.cover === 'masthead') {
    return { photo: mm(117, 57, 78, 66), title: null, aside: mm(15, 57, 96, 66) }
  }
  if (style.cover === 'duotone') {
    return { photo: mm(128, 86, 68, 50), title: null, aside: mm(14, 84, 106, 20) }
  }
  return PLAIN_BACK
}
