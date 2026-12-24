import type { EventLanguage } from '../events/eventLanguage'
import { chapterTitleWith, type BookHostTexts } from './bookHostTexts'
import type { BookPlan } from './bookPlan'
import type { ProgrammeLabels } from './bookProgramme'
import { NOIR_TOKENS, PLANCHE_TOKENS, type BookColours, type BookStyleDef } from './bookStyles'
import { BOOK_TEMPLATES, type TemplateId } from './bookTemplates'
import { BOOK_TEXTS } from './bookTexts'

/**
 * Spec 53, P6: the running foot of a page, its number and the name of its part of the book. One geometry for the PDF and
 * the host's preview. The number is the plan's (the one the contents page prints), never the PDF reader's, and the printer
 * version keeps it.
 */

export const FOLIO_MARGIN = 9
/** The hour, when the host asked for it, sits on the same line at the binding side: its width and the air before it. */
const HOUR_WIDTH = 16
const HOUR_AIR = 4
/** The space between the number and the name. */
export const FOLIO_GAP = 1.6
/** Where the line ends, in percent of the cut page: 10.1 mm from the foot, inside the printer's safe zone. */
const FOLIO_BOTTOM = 95.2
/**
 * What a numbered page draws above the foot (photograph slots, the guest book's sheets and their shadow) ends at this
 * percent of the cut page, 193.2 mm, so that the line keeps its air.
 */
export const FOLIO_CLEAR_Y = 92
/** The cut page across, in points: what turns a size into a percent of the page. */
const PAGE_POINTS = 595.28

/** The band of the line at a size: just its height, as low as it may go, so that it stays clear of the photographs above. */
export const folioLine = (size: number): { readonly y: number; readonly h: number } => {
  const h = Math.round(((size * 1.4) / PAGE_POINTS) * 100 * 1000) / 1000
  return { y: Math.round((FOLIO_BOTTOM - h) * 1000) / 1000, h }
}

/** In points at 21 cm. A long name shrinks to the style's smallest body size, and a pathological one further, never cut. */
export const FOLIO_FLOOR = 6

export type FolioSide = 'left' | 'right'

/** Page 1 (the title) is a right-hand page: odd numbers are on the right, their outer edge. */
export const folioSideOf = (number: number): FolioSide => (number % 2 === 1 ? 'right' : 'left')

/** Pages that carry no number. */
const UNNUMBERED: readonly TemplateId[] = [
  'title',
  'chapter',
  // Planche-contact opens a chapter on its sheet.
  'contactSheet',
  // A double page, one photograph over both faces.
  'wide',
  // Spec 53, P12: a photograph on the whole page carries no number.
  'bleedPage',
  'bleedSpread',
  'endpaper',
  'blank',
  'end',
]

export const hasFolio = (
  template: TemplateId,
  style: Pick<BookStyleDef, 'fullTemplate'>,
): boolean =>
  !UNNUMBERED.includes(template) && !(template === 'full' && style.fullTemplate === 'page')

/** The number of a plan page and the name of the part of the book it belongs to (`null`: the number alone). */
export interface FolioEntry {
  readonly number: number
  readonly title: string | null
}

/** The pages that leave the chapter or the section before them. */
const ENDS_SECTION: readonly TemplateId[] = [
  'title',
  'stats',
  'timeline',
  'missionOpen',
  'missionSheet',
  'textPage',
  'dedication',
  'thanks',
  'end',
  'endpaper',
]

/** One entry per page of the plan, in its order. */
export const folioEntriesOf = (
  plan: Pick<BookPlan, 'pages' | 'chapters' | 'favouritesPage' | 'guestbookPage'>,
  language: EventLanguage,
  host?: BookHostTexts,
  programme?: ProgrammeLabels,
): readonly FolioEntry[] => {
  const texts = BOOK_TEXTS[language]
  let next = 1
  let section: string | null = null
  // A book of one part has no chapter to name: its single title would foot the photographs of the whole evening.
  const named = plan.chapters.length > 1
  return plan.pages.map((page) => {
    const number = next
    next += BOOK_TEMPLATES[page.template].span
    const chapter = plan.chapters.find((c) => c.firstPage === number)
    if (chapter !== undefined && named)
      section = chapterTitleWith(chapter, language, host, programme)
    else if (page.template === 'favourites') section = texts.favourites
    else if (page.template === 'messages') section = texts.guestbook
    else if (ENDS_SECTION.includes(page.template)) section = null
    return { number, title: page.template === 'contents' ? texts.contents : section }
  })
}

/** A foot as one style sets it: its words, place, sizes and colours. */
export interface Folio {
  readonly number: string
  readonly title: string | null
  /** The outer edge the number sits on. */
  readonly side: FolioSide
  readonly box: { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
  readonly size: number
  /** The smallest size the name takes. */
  readonly minSize: number
  readonly gap: number
  readonly numberColor: string
  readonly titleColor: string
}

export const folioSize = (style: Pick<BookStyleDef, 'id'>): number =>
  // Caveat is small on the body: it takes a size more to read like the others.
  style.id === 'souvenir' ? 14 : 12

/** The quieter ink of a foot, in the styles that have one. */
export const footInk = (style: Pick<BookStyleDef, 'id'>, colours: BookColours): string =>
  style.id === 'noir'
    ? NOIR_TOKENS.soft
    : style.id === 'planche'
      ? PLANCHE_TOKENS.soft
      : colours.ink

export const folioOf = (
  page: { readonly template: TemplateId },
  entry: FolioEntry,
  style: BookStyleDef,
  colours: BookColours,
  hour: boolean,
): Folio | null => {
  if (!hasFolio(page.template, style)) return null
  const side = folioSideOf(entry.number)
  const w = 100 - 2 * FOLIO_MARGIN - (hour ? HOUR_WIDTH + HOUR_AIR : 0)
  return {
    number: String(entry.number),
    title: entry.title,
    side,
    box: {
      x: side === 'right' ? 100 - FOLIO_MARGIN - w : FOLIO_MARGIN,
      w,
      ...folioLine(folioSize(style)),
    },
    size: folioSize(style),
    minSize: style.minBodySize,
    gap: FOLIO_GAP,
    numberColor: colours.accentText,
    titleColor: footInk(style, colours),
  }
}

/** Where the hour goes on a numbered page: the same line, at the binding side. */
export const hourBesideFolio = (
  side: FolioSide,
  size: number,
): {
  readonly box: { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
  readonly align: FolioSide
} => ({
  box: {
    x: side === 'right' ? FOLIO_MARGIN : 100 - FOLIO_MARGIN - HOUR_WIDTH,
    w: HOUR_WIDTH,
    ...folioLine(size),
  },
  align: side === 'right' ? 'left' : 'right',
})

/**
 * The entry of each page of the printer plan (`planForPrint`), which keeps the plan's numbers. A double page it splits is
 * two pages, the second numbered after the first; the blanks it adds before the thanks have none, so the thanks keeps the
 * number the screen book gives it.
 */
export const printFoliosOf = (
  pages: readonly { readonly template: TemplateId }[],
  folios: readonly FolioEntry[],
  printPages: readonly { readonly template: TemplateId }[],
): readonly (FolioEntry | undefined)[] => {
  // A double page is two printer pages, unless the preset keeps it whole.
  const split =
    pages.filter((page) => page.template === 'wide').length -
    printPages.filter((page) => page.template === 'wide').length
  const padding = printPages.length - (pages.length + split)
  let at = 0
  return pages.flatMap((page, index): (FolioEntry | undefined)[] => {
    const entry = folios[index]!
    if (page.template === 'thanks') {
      at += padding + 1
      return [...Array<undefined>(padding).fill(undefined), entry]
    }
    const count = page.template === 'wide' && printPages[at]?.template !== 'wide' ? 2 : 1
    at += count
    return count === 1 ? [entry] : [entry, { ...entry, number: entry.number + 1 }]
  })
}
