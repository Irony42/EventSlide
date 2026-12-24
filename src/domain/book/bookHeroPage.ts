import { bigEnoughAt, cropsWithin, CLOSING_MAX_CROP, sharpAt } from './bookClosing'
import { focalRegion, temperedFocal } from './bookFocal'
import type { AutoFocal } from '../photos/autoFocal'
import { BOOK_TEMPLATES, type TemplateId, type TemplateSlot } from './bookTemplates'

/**
 * Spec 53, P12: a chapter's star photograph on a whole page to the edge, and one double page per book. New templates
 * (`bleedPage`, `bleedSpread`), never a new drawing of `full`: a stored plan keeps its look. The geometry here is read
 * by the PDF drawing, the preview and the proof. Like the last page (`bookClosing`), a photograph that would lose more
 * than 34 % is shown whole on the paper instead.
 */

export const isHeroTemplate = (template: TemplateId): boolean =>
  template === 'bleedPage' || template === 'bleedSpread'

/**
 * How far from the fold the point of interest of a double page's photograph must be, as a share of its width. The point is
 * one spot and the subject around it has a width: this much clears a subject up to 40 % wide centred on it. (The spec's
 * 8 % let a wedding cake standing in the middle be cut, its point resting on a fruit beside it.)
 */
export const SPREAD_OFF_FOLD = 0.2

/** The lines facing pages share (percent of the page): a photograph that reaches them starts and ends there. */
export const SHARED_TOP = 9
export const SHARED_FOOT = 88

interface Size {
  readonly width: number
  readonly height: number
}

const PAGE_MM = 210

const spanOf = (template: TemplateId): number => BOOK_TEMPLATES[template].span

/** Does the photograph fill the page (or the double page) without losing more than 34 %? */
export const heroFills = (template: TemplateId, photo: Size): boolean =>
  cropsWithin(photo, PAGE_MM * spanOf(template), PAGE_MM, CLOSING_MAX_CROP)

const ONE = { w: PAGE_MM, h: PAGE_MM }
const TWO = { w: 2 * PAGE_MM, h: PAGE_MM }

/** May a whole page keep this photograph (the host's choice, a stored plan): it fills it, and the proof accepts it. */
export const holdsFullPage = (photo: Size): boolean =>
  heroFills('bleedPage', photo) && bigEnoughAt(photo, ONE, false)

/** May the book compose it there itself: it holds the page, and the proof has nothing to say about it. */
export const takesFullPage = (photo: Size): boolean =>
  holdsFullPage(photo) && sharpAt(photo, ONE, false)

/**
 * May the double page keep this photograph: a landscape one that fills it, sharp enough across 420 mm, whose subject (its point
 * of interest) is more than 20 % away from the middle of what the two pages show, so that it does not fall in the fold.
 * No point: unknown, so no.
 */
// Landscape follows from the crop: a 2:1 page keeps at most 34 % off nothing narrower than 1.32:1.
export const holdsSpread = (
  photo: Size & { readonly autoFocal?: AutoFocal | null | undefined },
): boolean => {
  const point = photo.autoFocal
  if (point === null || point === undefined) return false
  if (!heroFills('bleedSpread', photo)) return false
  if (!bigEnoughAt(photo, TWO, false)) return false
  // A photograph wider than the two pages is cut at the sides around the tempered point: measure what is left.
  const shown = focalRegion(photo, 2, temperedFocal(point))
  return Math.abs((point.x * photo.width - shown.left) / shown.width - 0.5) > SPREAD_OFF_FOLD
}

/** May the book compose it on its double page itself: it holds it, and the proof has nothing to say about it. */
export const takesSpread = (photo: Parameters<typeof holdsSpread>[0]): boolean =>
  holdsSpread(photo) && sharpAt(photo, TWO, false)

/** A box in percent of the template's own width (a double page is one box of 100) and of the page's height. */
export interface HeroBox {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

export interface HeroLayout {
  /** The photograph is shown whole on the paper (it would lose too much by filling the page). */
  readonly contain: boolean
  readonly photo: HeroBox
  /** Where the caption and the first name go: on the photograph over a shade when it fills, under it when it is whole. */
  readonly caption: HeroBox
  readonly author: HeroBox
}

/** The words on a filled page, percent of one page: the right 60 %, 7 % from the edge, in the foot's safe zone. */
const ON_PHOTO = { x: 33, w: 60, captionY: 82, captionH: 7.5, authorY: 89.5, authorH: 4.5 } as const
/** The words under a photograph shown whole: they end on the shared foot line. */
const UNDER = { x: 9, w: 82, captionY: 81, captionH: 4, authorY: 85, authorH: 3 } as const

/**
 * `hasWords`: the page prints a caption or a first name (a photograph shown whole with none reaches the foot line).
 * A photograph shown whole on a double page sits on the right-hand page, never across the fold.
 */
export const heroLayoutOf = (template: TemplateId, photo: Size, hasWords: boolean): HeroLayout => {
  const span = spanOf(template)
  const contain = !heroFills(template, photo)
  // Percent of one page to percent of the template: the right-hand page of a double one.
  const onPage = (x: number, y: number, w: number, h: number): HeroBox => ({
    x: ((span - 1) * 100 + x) / span,
    y,
    w: w / span,
    h,
  })
  const words = contain ? UNDER : ON_PHOTO
  const foot = hasWords ? UNDER.captionY : SHARED_FOOT
  return {
    contain,
    photo: contain
      ? onPage(UNDER.x, SHARED_TOP, UNDER.w, foot - SHARED_TOP)
      : { x: 0, y: 0, w: 100, h: 100 },
    caption: onPage(words.x, words.captionY, words.w, words.captionH),
    author: onPage(words.x, words.authorY, words.w, words.authorH),
  }
}

/** The photograph's slot as the drawing code and the preview read a slot: `contain` when it is shown whole. */
export const heroSlotOf = (template: TemplateId, photo: Size, hasWords: boolean): TemplateSlot => {
  const { contain, photo: box } = heroLayoutOf(template, photo, hasWords)
  return { ...box, role: 'hero', ...(contain ? { contain: true as const } : {}) }
}

/** The templates whose photographs run from 8 to 92 % (`twoStack`, `heroTwo`, `grid4`…): they are drawn between the shared lines. */
const TALL = { top: 8, foot: 92 } as const

/**
 * A slot moved onto the shared lines: the whole page's group is scaled about the middle, so no photograph changes shape
 * (and none is cropped more). A lone photograph (`single`) starts on the top line and leaves its caption room below.
 */
export const onSharedLines = (template: TemplateId, slot: TemplateSlot): TemplateSlot => {
  if (template === 'single') return { ...slot, y: SHARED_TOP, h: 70 }
  const slots = BOOK_TEMPLATES[template].slots
  const reaches =
    template !== 'favourites' &&
    slots.length > 1 &&
    Math.min(...slots.map((s) => s.y)) === TALL.top &&
    Math.max(...slots.map((s) => s.y + s.h)) === TALL.foot
  if (!reaches) return slot
  const k = (SHARED_FOOT - SHARED_TOP) / (TALL.foot - TALL.top)
  return {
    ...slot,
    x: 50 + (slot.x - 50) * k,
    y: SHARED_TOP + (slot.y - TALL.top) * k,
    w: slot.w * k,
    h: slot.h * k,
  }
}
