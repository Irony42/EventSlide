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

const TITLE_SIZES = { titleSize: 51, titleMin: 14, subtitleSize: 16, subtitleMin: 9 } as const

const FRONT: Readonly<Record<'classique' | 'noir', FrontCoverLayout>> = {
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
}

type Style = Pick<BookStyleDef, 'id' | 'cover'>

/** Whether the cover drawn is the style's own, not one the host picked over it. */
const isOwnCover = (style: Style): boolean => style.cover === BOOK_STYLE_DEFS[style.id].cover

export const frontCoverLayoutOf = (style: Style): FrontCoverLayout | null =>
  isOwnCover(style) && (style.id === 'classique' || style.id === 'noir') ? FRONT[style.id] : null
