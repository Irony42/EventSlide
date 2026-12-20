import type { BookStyle } from './bookOptionsV2'
import type { PlanPage } from './bookPlan'
import { PRINT_PRESETS, type PrintPresetDef } from './bookPrintPresets'
import { BOOK_STYLE_DEFS } from './bookStyles'
import {
  BOOK_TEMPLATES,
  cropCeilingFor,
  cropLoss,
  pageCountOf,
  withinCropCeiling,
  type TemplateId,
} from './bookTemplates'

/** The printer's version (spec 26, 4.8): 210 mm square, 3 mm of bleed on each edge. */
export const PRINT_TRIM_MM = 210
export const PRINT_BLEED_MM = 3
export const PRINT_PAGE_MM = PRINT_TRIM_MM + 2 * PRINT_BLEED_MM
/** Text stays this far from the cut edge. */
export const PRINT_SAFE_MM = 10
/** Photographs that are not full-page keep this far from the edge, binding side included. */
export const PRINT_BINDING_MM = 15
export const PRINT_MIN_PAGES = 24
export const PRINT_MAX_PAGES = 200

export type PrintPlan =
  | { readonly kind: 'ready'; readonly pages: readonly PlanPage[] }
  | { readonly kind: 'tooManyPages'; readonly pageCount: number }

/**
 * The page standing in for a `wide` photograph, which cannot print across a gutter: `chapter` +
 * `full` when the style allows it **and** the photograph stays under the crop ceiling on a square
 * page (a 16:9 lead never does), otherwise `chapter` + `single`, which never crops. Both fill the
 * two pages `wide` covered, so parity never changes.
 */
const wideReplacement = (style: BookStyle, photo: PhotoSize | undefined): TemplateId =>
  BOOK_STYLE_DEFS[style].wide &&
  photo !== undefined &&
  withinCropCeiling(
    cropLoss(photo, BOOK_TEMPLATES.full.slots[0]!, 1),
    cropCeilingFor('full', BOOK_STYLE_DEFS[style].fullBleed),
  )
    ? 'full'
    : 'single'

/** The pixel size of a photograph, by id: what the printer plan needs to judge a crop. */
export type PhotoSize = { readonly width: number; readonly height: number }

/**
 * The same plan for the printer: `wide` replaced, blanks added before `thanks` up to 24 pages,
 * and no version at all above 200 pages (the screen book is still made).
 * The plan always ends with `thanks` then `end`, `end` being last. The padding blanks sit side by
 * side before `thanks`: "never two blanks in a row" is a rule of the screen book only.
 */
export const planForPrint = (
  pages: readonly PlanPage[],
  style: BookStyle,
  sizes: ReadonlyMap<string, PhotoSize>,
  preset: PrintPresetDef = PRINT_PRESETS.standard,
): PrintPlan => {
  // A layflat book lies open, so a double page stays one photograph across two pages (when the style draws one at all).
  const keepWide = preset.layflat && BOOK_STYLE_DEFS[style].wide
  const expanded = pages.flatMap((page): PlanPage[] =>
    page.template === 'wide' && !keepWide
      ? [
          { ...page, template: 'chapter', slots: [] },
          {
            ...page,
            template: wideReplacement(style, sizes.get(page.slots[0]!.photoId)),
          },
        ]
      : [page],
  )
  const count = pageCountOf(expanded)
  if (count > PRINT_MAX_PAGES) return { kind: 'tooManyPages', pageCount: count }
  const padding = Math.max(0, PRINT_MIN_PAGES - count)
  const blanks: PlanPage[] = Array.from({ length: padding }, () => ({
    template: 'blank',
    slots: [],
  }))
  // Before `thanks`, which an endpaper sheet may follow by `end` and two faces.
  const at = expanded.findIndex((page) => page.template === 'thanks')
  return { kind: 'ready', pages: [...expanded.slice(0, at), ...blanks, ...expanded.slice(at)] }
}

const mmOf = (pct: number): number => (pct / 100) * PRINT_TRIM_MM

interface Box {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

/** Is a box closer than the given distance to one of the four cut edges of the 210 mm page? */
export const closeToEdge = (box: Box, minMm: number): boolean =>
  [mmOf(box.x), mmOf(box.y), mmOf(100 - box.x - box.w), mmOf(100 - box.y - box.h)].some(
    (distance) => distance < minMm,
  )

const indexesWhere = <T>(items: readonly T[], test: (item: T) => boolean): number[] =>
  [...items.keys()].filter((index) => test(items[index]!))

/** Text boxes closer than 10 mm to the cut edge, by template: empty for a safe template. */
export const unsafeTextBoxes = (template: TemplateId): number[] =>
  indexesWhere(BOOK_TEMPLATES[template].texts, (box) => closeToEdge(box, PRINT_SAFE_MM))

/** Photograph slots (other than full-page ones) closer than the preset's binding margin (15 mm by default) to an edge. */
export const unsafePhotoSlots = (
  template: TemplateId,
  bindingMm: number = PRINT_BINDING_MM,
): number[] =>
  indexesWhere(
    BOOK_TEMPLATES[template].slots,
    (slot) => !(slot.w === 100 && slot.h === 100) && closeToEdge(slot, bindingMm),
  )

/** A size in pixels. */
export interface PixelBox {
  readonly width: number
  readonly height: number
}

/**
 * The size a photograph is prepared at for the printer, **never larger than its own pixels** (spec 48, A1): the box at 300 dpi
 * when the source covers it, otherwise the same shape at the source's scale. A photograph of 800 px on a full page weighs
 * ~150 KB instead of ~3 MB and loses nothing, as the PDF viewer or the press stretches it either way.
 *
 * `cover`: the box's own shape (the page places the image by `min(rect / image)`, so the shape must stay the box's, which
 * `withoutEnlargement` of `sharp` does not promise); `source` is the pixels the crop starts from, the whole photograph or the
 * region the host aimed. `contain`: the photograph's own shape, reduced to fit the box.
 */
export const printTarget = (
  source: PixelBox,
  box: PixelBox,
  fit: 'cover' | 'contain',
): PixelBox => {
  if (fit === 'contain') {
    const k = Math.min(1, box.width / source.width, box.height / source.height)
    return {
      width: Math.max(1, Math.round(source.width * k)),
      height: Math.max(1, Math.round(source.height * k)),
    }
  }
  // The largest region of the box's shape the source holds, and how many of its pixels each box pixel gets.
  const regionWidth = Math.min(source.width, (source.height * box.width) / box.height)
  const k = Math.min(1, regionWidth / box.width)
  // The larger side is rounded, the other follows from it, so a thin box keeps its shape to the pixel.
  if (box.width >= box.height) {
    const width = Math.max(1, Math.round(box.width * k))
    return { width, height: Math.max(1, Math.round((width * box.height) / box.width)) }
  }
  const height = Math.max(1, Math.round(box.height * k))
  return { width: Math.max(1, Math.round((height * box.width) / box.height)), height }
}

/** A box whose longest side is over this many pixels at 300 dpi (a full page is 2 480, a double page 4 960) is drawn from the original. */
export const PRINT_ORIGINAL_ABOVE_PX = 2000

/**
 * The rendition a photograph is drawn from at its place in the printer version (spec 48, 8: the fallback the bench asked for).
 * The original decodes 12 Mpx for a photograph the page shows at 1 000 px, which made the printer file twice as slow to draw:
 * a box of 2 000 px or less takes the `display` rendition (2 560 px, which covers it), a larger one (full page, double page)
 * the original, whose pixels the proof counts (`dpiAt`).
 */
export const printSourceFor = (boxMm: {
  readonly w: number
  readonly h: number
}): 'display' | 'original' =>
  Math.max(boxMm.w, boxMm.h) * (300 / 25.4) > PRINT_ORIGINAL_ABOVE_PX ? 'original' : 'display'
