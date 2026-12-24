import type { PhotoId } from '../shared/ids'
import type { BookPlan } from './bookPlan'
import { BOOK_DPI_BLOCK, dpiAt, resolutionLevel } from './bookProof'
import type { BookStyleDef } from './bookStyles'
import { cropLoss, withinCropCeiling } from './bookTemplates'
import type { BoxMm } from './bookTextBoxes'

/**
 * The last page (spec 53, P8): the last photograph of the evening, on the whole page, with its line and the mention at
 * the foot. Nothing of it is stored: the plan is read when the book is drawn, so an older draft takes it too and a
 * photograph that left the plan leaves this page.
 */

/** Pierre, 23/12: one photograph in a whole page may be cropped this far; past it, it is shown whole. */
export const CLOSING_MAX_CROP = 0.34

const PAGE_MM = 210
/** May a photograph be printed over a box of the cut page(s) at all: the proof does not refuse it. */
export const bigEnoughAt = (
  photo: { readonly width: number; readonly height: number },
  boxMm: { readonly w: number; readonly h: number },
  contained: boolean,
): boolean => dpiAt(photo, boxMm, contained, 'original') >= BOOK_DPI_BLOCK

/**
 * Sharp enough that the proof says nothing (`resolutionLevel`, over one page or two): what the book asks of a photograph it
 * chooses **itself** for a whole page or across two. The host may still choose one the proof only warns about.
 */
export const sharpAt = (
  photo: { readonly width: number; readonly height: number },
  boxMm: { readonly w: number; readonly h: number },
  contained: boolean,
  span: 1 | 2,
): boolean => resolutionLevel(dpiAt(photo, boxMm, contained, 'original'), span) === 'sharp'

/** May a photograph be cropped to a box of `width` by `height` mm, losing no more than `ceiling`? */
export const cropsWithin = (
  photo: { readonly width: number; readonly height: number },
  width: number,
  height: number,
  ceiling: number = CLOSING_MAX_CROP,
): boolean =>
  withinCropCeiling(cropLoss(photo, { x: 0, y: 0, w: width, h: height, role: 'hero' }, 1), ceiling)

export interface ClosingCandidate {
  readonly width: number
  readonly height: number
  readonly createdAt: Date
}

/**
 * The last photograph to arrive, among those on the book's pages and sharp enough there; `null` when the book has none, and the
 * last page is then the one it always was. Chapters follow one another in time, so this is the last of the last chapter,
 * then of the one before. Arrival decides, not the page: only an opening page says which chapter it belongs to.
 */
export const closingPhotoOf = (
  plan: Pick<BookPlan, 'pages'>,
  photos: ReadonlyMap<PhotoId, ClosingCandidate>,
): PhotoId | null => {
  let best: { id: PhotoId; at: number } | null = null
  for (const page of plan.pages) {
    for (const { photoId } of page.slots) {
      const photo = photos.get(photoId)
      if (photo === undefined) continue
      const whole = !cropsWithin(photo, PAGE_MM, PAGE_MM)
      if (!sharpAt(photo, { w: PAGE_MM, h: PAGE_MM }, whole, 1)) {
        continue
      }
      const at = photo.createdAt.getTime()
      if (best === null || at > best.at || (at === best.at && photoId > best.id)) {
        best = { id: photoId, at }
      }
    }
  }
  return best?.id ?? null
}

export type ClosingRowKind = 'goodbye' | 'endNote' | 'notes' | 'credit' | 'mention'

export interface ClosingRow extends BoxMm {
  readonly kind: ClosingRowKind
  readonly text: string
  readonly role: 'title' | 'body' | 'authors'
  readonly size: number
  readonly floor: number
  readonly align: 'left' | 'center' | 'right'
}

export interface ClosingPage {
  /** The photograph is shown whole, on paper, rather than cropped to the edges. */
  readonly contain: boolean
  /** Where it goes, in mm of the cut page; a box that reaches an edge runs into the bleed. */
  readonly photo: BoxMm
  /** `shade`: the words on the photograph, over a shade from `top`; `paper`: on the page's own paper. */
  readonly foot: { readonly kind: 'shade' | 'paper'; readonly top: number }
  readonly rows: readonly ClosingRow[]
}

export interface ClosingWords {
  /** La Gazette's sign-off and Riso's goodbye. */
  readonly goodbye: string | null
  readonly endNote: string | null
  /** The room the style gives the host's line. */
  readonly endNoteRoom: { readonly w: number; readonly h: number }
  /** What the book leaves out, one note per line. */
  readonly notes: string
  readonly credit: string
  readonly mention: string
}

/** The words stop 10 mm from the cut (the printer's safe zone). */
const FOOT_MM = 200
const SIDE_MM = 12

export const closingPageOf = (
  style: Pick<BookStyleDef, 'mount' | 'minBodySize'>,
  photo: { readonly width: number; readonly height: number },
  words: ClosingWords,
): ClosingPage => {
  const floor = Math.max(7, style.minBodySize)
  const rows: ClosingRow[] = [
    {
      kind: 'credit',
      text: words.credit,
      role: 'body',
      size: 12,
      floor,
      align: 'left',
      x: SIDE_MM,
      y: FOOT_MM - 11,
      w: 122,
      h: 11,
    },
    {
      kind: 'mention',
      text: words.mention,
      role: 'body',
      size: Math.max(10, style.minBodySize),
      floor,
      align: 'right',
      x: PAGE_MM - SIDE_MM - 58,
      y: FOOT_MM - 11,
      w: 58,
      h: 11,
    },
  ]
  let top = FOOT_MM - 11
  const stack = (row: Omit<ClosingRow, 'x' | 'y' | 'align'>): void => {
    top -= row.h + 2
    rows.push({ ...row, x: (PAGE_MM - row.w) / 2, y: top, align: 'center' })
  }
  // From the foot up: what the book leaves out, the host's line, the style's goodbye.
  if (words.notes !== '') {
    stack({ kind: 'notes', text: words.notes, role: 'body', size: 10, floor, w: 180, h: 14 })
  }
  if (words.endNote !== null) {
    const { w, h } = words.endNoteRoom
    stack({ kind: 'endNote', text: words.endNote, role: 'body', size: 12, floor, w, h })
  }
  if (words.goodbye !== null) {
    stack({
      kind: 'goodbye',
      text: words.goodbye,
      role: 'title',
      size: 24,
      floor: 14,
      w: 180,
      h: 14,
    })
  }
  // Riso prints no transparency: its words are on a strip of paper under the photograph, as on its full pages.
  const paper = style.mount === 'duotone'
  const stripTop = top - 4
  const contain = !cropsWithin(photo, PAGE_MM, paper ? stripTop : PAGE_MM)
  if (contain) {
    return {
      contain,
      photo: { x: 15, y: 15, w: PAGE_MM - 30, h: stripTop - 15 },
      foot: { kind: 'paper', top: stripTop },
      rows,
    }
  }
  return {
    contain,
    photo: { x: 0, y: 0, w: PAGE_MM, h: paper ? stripTop : PAGE_MM },
    foot: { kind: paper ? 'paper' : 'shade', top: paper ? stripTop : top - 22 },
    rows,
  }
}
