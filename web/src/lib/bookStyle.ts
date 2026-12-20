import type { AlbumBookStyle, ThemeAmbiance } from './api/dto'

/**
 * The style an ambiance suggests, so the photo book's form opens on the book that looks like the
 * wall (spec 26). A copy of `defaultBookStyle` in `src/domain/book/bookOptionsV2.ts`, which the web
 * app cannot import; `bookStyle.test.ts` reads that file and fails when the two disagree.
 */
export const defaultBookStyle = (ambiance: ThemeAmbiance): AlbumBookStyle => {
  switch (ambiance) {
    case 'riviera':
    case 'cabaret':
      return 'magazine'
    case 'minuit':
    case 'sortilege':
    case 'flocons':
      return 'noir'
    case 'guinguette':
    case 'billetdoux':
      return 'riso'
    case 'bivouac':
    case 'veillee':
      return 'souvenir'
    case 'eventslide':
    case 'champs':
    case 'noces':
    case 'champagne':
    case 'custom':
      return 'classique'
  }
}

/** The styles, in the order the cards are laid out. */
export const BOOK_STYLES: readonly AlbumBookStyle[] = [
  'classique',
  'magazine',
  'souvenir',
  'noir',
  'planche',
  'gazette',
  'collection',
  'riso',
]

/** The lengths of a selection and the photographs each aims at (`BOOK_SELECTION_TARGETS` on the server). */
export const BOOK_LENGTHS = ['short', 'medium', 'long'] as const
export type BookLength = (typeof BOOK_LENGTHS)[number]
export const BOOK_LENGTH_TARGET: Readonly<Record<BookLength, 60 | 120 | 200>> = {
  short: 60,
  medium: 120,
  long: 200,
}

/** The most pages a printer accepts (`PRINT_MAX_PAGES` on the server). */
export const BOOK_PRINT_MAX_PAGES = 200

/**
 * The printer presets (`PRINT_PRESETS` on the server, spec 48): the ids in the order the list shows them, and what each does
 * that the form says out loud. The thickness of the paper stays on the server, which computes the spine.
 */
export const BOOK_PRINT_PRESETS = ['standard', 'glued', 'layflat', 'noBleed'] as const
export type BookPrintPreset = (typeof BOOK_PRINT_PRESETS)[number]
export const BOOK_PRINT_PRESET_FACTS: Readonly<
  Record<
    BookPrintPreset,
    { readonly bleedMm: 0 | 3; readonly spread: boolean; readonly layflat: boolean }
  >
> = {
  standard: { bleedMm: 3, spread: false, layflat: false },
  glued: { bleedMm: 3, spread: true, layflat: false },
  layflat: { bleedMm: 3, spread: true, layflat: true },
  noBleed: { bleedMm: 0, spread: false, layflat: false },
}
