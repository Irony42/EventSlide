import type { EventLanguage } from '../events/eventLanguage'
import type { PlanPage } from './bookPlan'
import type { BookStyleDef } from './bookStyles'
import { pageCountOf } from './bookTemplates'

/**
 * Spec 53, P18: the chapter opening that faces a photograph running to the edge is set like a printed book: a very large
 * title high on the page, fitted down for a long name, the hours and place under it in italic, and the credit of the
 * facing photograph at the foot. Only the styles with whole pages (`heroPages`), in their own face and on their own
 * paper. The PDF (`draw/opening.ts`) and the preview read this.
 */
export const opensLarge = (style: Pick<BookStyleDef, 'heroPages' | 'chapterOpener'>): boolean =>
  style.heroPages && (style.chapterOpener === 'centered' || style.chapterOpener === 'glassine')

/** Sizes in points at 21 cm, leading as a share of the size. `lines`: the title never takes more. */
export const OPENING = {
  title: { size: 77, floor: 30, leading: 0.98, lines: 3 },
  meta: { size: 20, floor: 13, leading: 1.35 },
  numeral: { size: 26, floor: 20 },
  credit: { size: 14, floor: 10 },
  /** The air between the title and the hours, in percent of the page. */
  gap: 4.5,
} as const

/** Percent of the page. */
export interface OpeningBox {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

export interface OpeningLayout {
  /** The chapter's number above the title, on Album noir's tracing paper; `null` elsewhere. */
  readonly numeral: OpeningBox | null
  /** The title's box; the hours follow it, `OPENING.gap` under the room it really takes. */
  readonly title: OpeningBox
  /** Where the hours and place must have ended. */
  readonly metaEnd: number
  readonly credit: OpeningBox
  /** The italic face of the style: its body face, or the one it writes names in. */
  readonly italic: 'body' | 'authors'
}

export const openingLayout = (style: Pick<BookStyleDef, 'chapterOpener'>): OpeningLayout =>
  style.chapterOpener === 'glassine'
    ? {
        // Inside the frame of the tracing paper, 12 mm from the edges.
        numeral: { x: 11.5, y: 11, w: 77, h: 6 },
        title: { x: 11.5, y: 19, w: 77, h: 42 },
        metaEnd: 78,
        credit: { x: 11.5, y: 84, w: 77, h: 4.5 },
        italic: 'authors',
      }
    : {
        numeral: null,
        title: { x: 9, y: 8.4, w: 82, h: 44 },
        metaEnd: 78,
        credit: { x: 9, y: 83.5, w: 82, h: 4.5 },
        italic: 'body',
      }

/**
 * The hours, the place and the count, each on a line of its own (the host's own subtitle is cut at the same « · »). Never
 * more than three lines: what is left stays on the third, so that a subtitle of many dots does not run down the page.
 */
export const openingMetaLines = (subtitle: string): readonly string[] => {
  const parts = subtitle.split(' · ')
  return parts.length <= 3 ? parts : [...parts.slice(0, 2), parts.slice(2).join(' · ')]
}

/**
 * The openings and the whole page each of them faces, by their places in `pages`: the whole page's first name and hour are
 * then written at the opening's foot, unless it has a caption of its own (the name signs it there).
 */
export const creditedPairs = (
  pages: readonly PlanPage[],
  style: Pick<BookStyleDef, 'heroPages' | 'chapterOpener'>,
): ReadonlyMap<number, number> => {
  const pairs = new Map<number, number>()
  if (!opensLarge(style)) return pairs
  pages.forEach((page, at) => {
    if (page.template !== 'chapter') return
    // A left page (even number) faces the next one; a right page the one before.
    const facing = (pageCountOf(pages.slice(0, at)) + 1) % 2 === 0 ? at + 1 : at - 1
    const hero = pages[facing]
    if (hero?.template === 'bleedPage' && hero.chapter === page.chapter) pairs.set(at, facing)
  })
  return pairs
}

/** French elides before a vowel: "Photo d’Inès". Before an h it is left as written ("de Hugo"). */
const ELIDES = /^[aàâeéèêëiîïoôuùûAÀÂEÉÈÊËIÎÏOÔUÙÛ]/

const CREDITS: Readonly<Record<EventLanguage, (author: string) => string>> = {
  fr: (author) => (ELIDES.test(author) ? `Photo d’${author}` : `Photo de ${author}`),
  en: (author) => `Photo by ${author}`,
  de: (author) => `Foto von ${author}`,
  es: (author) => `Foto de ${author}`,
  it: (author) => `Foto di ${author}`,
  nl: (author) => `Foto van ${author}`,
  pt: (author) => `Foto de ${author}`,
}

/** "Photo de Hugo, 17 h 04". */
export const openingCredit = (language: EventLanguage, author: string, time: string): string =>
  `${CREDITS[language](author)}, ${time}`
