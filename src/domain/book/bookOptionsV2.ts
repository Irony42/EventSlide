import type { EventLanguage } from '../events/eventLanguage'
import type { ThemeAmbiance } from '../events/eventTheme'
import type { BookLayout } from './bookLayout'
import type { BookPrintPreset } from './bookPrintPresets'
import { DEFAULT_BOOK_TIME_ZONE } from './bookTime'

/**
 * The look of a book (spec 26, 4.7). A closed list: adding "Nuit" later is one member here and
 * one entry in `bookStyles.ts`.
 */
export const BOOK_STYLES = [
  'classique',
  'magazine',
  'souvenir',
  'noir',
  'planche',
  'gazette',
  'collection',
  'riso',
] as const
export type BookStyle = (typeof BOOK_STYLES)[number]

/** The three lengths of a selection, in photographs (the host reads "environ 60 photos"). */
export const BOOK_SELECTION_TARGETS = [60, 120, 200] as const
export type BookSelectionTarget = (typeof BOOK_SELECTION_TARGETS)[number]

export type BookSelection =
  { readonly kind: 'all' } | { readonly kind: 'best'; readonly target: BookSelectionTarget }

/**
 * The design choices of spec 46, all optional: an absent one is the default (`auto` for the
 * enumerations, `none` for the endpapers, `false` for the flags), so a book stored before them reads
 * the same and a stored options object stays byte-for-byte what it was until the host picks one.
 * The renderer reads them from B6 on; until then a stored choice is kept and ignored.
 */
export const BOOK_COVERS = [
  'auto',
  'plain',
  'photoFull',
  'cloth',
  'masthead',
  'typeBig',
  'cahier',
  'roll',
] as const
export type BookCoverChoice = (typeof BOOK_COVERS)[number]
export const BOOK_OPENERS = [
  'auto',
  'hour',
  'contact',
  'bandeau',
  'glassine',
  'tab',
  'flat',
] as const
export type BookOpenerChoice = (typeof BOOK_OPENERS)[number]
export const BOOK_ENDPAPERS = ['none', 'colour', 'mosaic', 'pattern'] as const
export type BookEndpapersChoice = (typeof BOOK_ENDPAPERS)[number]
export const BOOK_GUESTBOOKS = [
  'auto',
  'postcards',
  'letters',
  'columns',
  'cards',
  'pencil',
  'back',
] as const
export type BookGuestbookChoice = (typeof BOOK_GUESTBOOKS)[number]

export interface BookDesignOptions {
  readonly cover?: BookCoverChoice | undefined
  readonly opener?: BookOpenerChoice | undefined
  readonly endpapers?: BookEndpapersChoice | undefined
  readonly guestbook?: BookGuestbookChoice | undefined
  /** The evening's curve of photographs per quarter of an hour. */
  readonly timeline?: boolean | undefined
  /** The hour of the first photograph of a page beside its folio. */
  readonly hourFooter?: boolean | undefined
  /** Cases left empty for the photographs the selection did not keep (Collection). Plain six-cell pages: no hero sticker, no burst. */
  readonly emptyCases?: boolean | undefined
  /** Lifts dark photographs a little and sharpens the printer version (spec 48, 4.3). **Absent means on**: see `autoRetouchOf`. */
  readonly autoRetouch?: boolean | undefined
  /** Spec 49: one double page for each mission that was answered (absent = off). */
  readonly missions?: boolean | undefined
  /** Spec 48, A5: the printer preset (bleed, cover and spine, binding margin, layflat). Absent = `standard`, the file made before presets. */
  readonly printPreset?: BookPrintPreset | undefined
}

/** Is the automatic retouch on? An absent choice is yes (spec 48, question 1): a book requested before it reads as asked for it. */
export const autoRetouchOf = (options: { readonly autoRetouch?: boolean | undefined }): boolean =>
  options.autoRetouch !== false

/** The design choices that were actually made: an undefined one is left out, so that a stored object stays as small as the host's choices. */
export const designOptionsOf = (source: BookDesignOptions): BookDesignOptions => {
  const kept: { -readonly [K in keyof BookDesignOptions]: BookDesignOptions[K] } = {}
  if (source.cover !== undefined) kept.cover = source.cover
  if (source.opener !== undefined) kept.opener = source.opener
  if (source.endpapers !== undefined) kept.endpapers = source.endpapers
  if (source.guestbook !== undefined) kept.guestbook = source.guestbook
  if (source.timeline !== undefined) kept.timeline = source.timeline
  if (source.hourFooter !== undefined) kept.hourFooter = source.hourFooter
  if (source.emptyCases !== undefined) kept.emptyCases = source.emptyCases
  if (source.autoRetouch !== undefined) kept.autoRetouch = source.autoRetouch
  if (source.missions !== undefined) kept.missions = source.missions
  if (source.printPreset !== undefined) kept.printPreset = source.printPreset
  return kept
}

/** What the host chose, version 2. The title and subtitle are the host's text, not a guest's. */
export interface BookOptionsV2 extends BookDesignOptions {
  readonly title: string
  readonly subtitle: string
  readonly language: EventLanguage
  readonly style: BookStyle
  readonly selection: BookSelection
  readonly showAuthors: boolean
  readonly showCaptions: boolean
  readonly includeGuestbook: boolean
  readonly printVersion: boolean
  /** IANA name, from the host's browser; see `normalizeTimeZone`. */
  readonly timeZone: string
}

/** The options a 3.14 client sends: A4, one or four photos a page, no story. */
export interface LegacyBookOptions {
  readonly title: string
  readonly subtitle: string
  readonly language: EventLanguage
  readonly layout: BookLayout
  readonly showAuthors: boolean
  readonly showCaptions: boolean
}

/**
 * The style an ambiance suggests, so the form opens on the book that looks like the wall.
 * The web keeps its own copy (it cannot import `src/`), pinned by a contract test.
 */
export const defaultBookStyle = (ambiance: ThemeAmbiance): BookStyle => {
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

/**
 * The v2 options of a v1 request: what the migration writes into every stored row, and what a
 * page left open across the update gets when it still sends `layout`. The layout is dropped:
 * a v1 book is a Classique book with every photograph and no guest book.
 */
export const legacyBookOptions = (legacy: LegacyBookOptions): BookOptionsV2 => ({
  title: legacy.title,
  subtitle: legacy.subtitle,
  language: legacy.language,
  style: 'classique',
  selection: { kind: 'all' },
  showAuthors: legacy.showAuthors,
  showCaptions: legacy.showCaptions,
  includeGuestbook: false,
  printVersion: false,
  timeZone: DEFAULT_BOOK_TIME_ZONE,
})
