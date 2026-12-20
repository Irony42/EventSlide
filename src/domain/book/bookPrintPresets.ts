/**
 * The printer presets (spec 48, A5): what a printer's file needs that differs from one printer to the next, as a table.
 *
 * **Every number here is generic and written before A6** (the real sample order that measures a real spine and judges the fold).
 * When A6 has answered, the table changes, nothing else: the spine, the cover and the plan read it and nothing else.
 */
export const BOOK_PRINT_PRESETS = ['standard', 'glued', 'layflat', 'noBleed'] as const
export type BookPrintPreset = (typeof BOOK_PRINT_PRESETS)[number]

export interface PrintPresetDef {
  readonly id: BookPrintPreset
  /** The bleed on each edge, in millimetres: 3, or 0 when the printer adds its own. */
  readonly bleedMm: 0 | 3
  /** `pages`: the back then the front, two pages, no spine (what has always been made). `spread`: one sheet, back · spine · front. */
  readonly cover: 'pages' | 'spread'
  /** The thickness of one leaf (two pages) of the paper, in millimetres; `null` when the cover has no spine. */
  readonly leafMm: number | null
  /** How far from an edge a photograph that is not full page keeps, in millimetres. Never over `PRINT_BINDING_MM_MAX`. */
  readonly bindingMm: number
  /** Whether a double page (`wide`) is kept as one photograph across two pages. */
  readonly layflat: boolean
}

/** The layout is in percent and shared with the preview: a binding margin wider than this would need new templates. */
export const PRINT_BINDING_MM_MAX = 15

/** A spine at least this wide carries the title, read from top to bottom (European use); narrower, it stays plain. */
export const SPINE_TITLE_MIN_MM = 6

export const PRINT_PRESETS: Readonly<Record<BookPrintPreset, PrintPresetDef>> = {
  // Today's file, byte for byte: 3 mm of bleed, two cover pages, 15 mm.
  standard: {
    id: 'standard',
    bleedMm: 3,
    cover: 'pages',
    leafMm: null,
    bindingMm: 15,
    layflat: false,
  },
  // Generic, before A6: a coated 150 g paper is about 0.15 mm a leaf.
  glued: { id: 'glued', bleedMm: 3, cover: 'spread', leafMm: 0.15, bindingMm: 12, layflat: false },
  // Generic, before A6: the thick photographic paper of a layflat book is about 0.32 mm a leaf.
  layflat: {
    id: 'layflat',
    bleedMm: 3,
    cover: 'spread',
    leafMm: 0.32,
    bindingMm: 8,
    layflat: true,
  },
  // Generic, before A6: the printer adds the bleed, so the file is the cut size.
  noBleed: {
    id: 'noBleed',
    bleedMm: 0,
    cover: 'pages',
    leafMm: null,
    bindingMm: 12,
    layflat: false,
  },
}

export const isPrintPreset = (value: unknown): value is BookPrintPreset =>
  typeof value === 'string' && (BOOK_PRINT_PRESETS as readonly string[]).includes(value)

/** The preset a book asks for: an absent choice is `standard` (spec 48, question 3). */
export const printPresetOf = (options: {
  readonly printPreset?: BookPrintPreset | undefined
}): PrintPresetDef => PRINT_PRESETS[options.printPreset ?? 'standard']

/**
 * The spine of a book of `pages` interior pages, in millimetres: half the pages are leaves, each `leafMm` thick, **rounded up to
 * the half millimetre** (a printer's spine is never thinner than the block). `0` for a preset whose cover has no spine.
 * An odd count is read as the even one above it: a leaf has two pages.
 */
export const spineMm = (pages: number, preset: PrintPresetDef): number => {
  if (preset.cover !== 'spread' || preset.leafMm === null) return 0
  const leaves = Math.ceil(pages / 2)
  // The small subtraction keeps 3.0000000000000004 from rounding up to 3.5.
  return Math.ceil(leaves * preset.leafMm * 2 - 1e-9) / 2
}

/** The sheet of the printer cover, in millimetres, bleed included: the two covers and the spine in one piece, or one cover. */
export const coverSheetMm = (
  pages: number,
  preset: PrintPresetDef,
  trimMm: number,
): { readonly width: number; readonly height: number; readonly spine: number } => {
  const spine = spineMm(pages, preset)
  const pageCount = preset.cover === 'spread' ? 2 : 1
  return {
    width: pageCount * trimMm + spine + 2 * preset.bleedMm,
    height: trimMm + 2 * preset.bleedMm,
    spine,
  }
}
