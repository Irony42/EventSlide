import { GEL_PEN } from './bookCaptionLayout'
import { GRID_CAPTION, writesUnderGrid } from './bookGridCaption'
import { frontCoverLayoutOf } from './bookCoverDesign'
import type { BookStyle } from './bookOptionsV2'
import { isHeroTemplate } from './bookHeroPage'
import { slotForStyle } from './bookSlots'
import { BOOK_STYLE_DEFS, type BookChapterOpener, type BookCover } from './bookStyles'
import { BOOK_TEMPLATES, type TemplateId } from './bookTemplates'

/**
 * Spec 47, 4.8: where each text the host may write over is drawn, per style: the box it goes in, the role of its face, its
 * base size and the floor it never goes under. Read off the drawing code (`draw/covers.ts`, `chapters.ts`, `textPages.ts` and
 * each style's own file); the measurer turns a spec into "fits / smaller / overflow" for the proof. Pure: points, no pdfkit.
 */

export interface TextSpec {
  readonly role: 'title' | 'body' | 'authors' | 'caption'
  /** The box, in points. */
  readonly width: number
  readonly height: number
  readonly size: number
  readonly floor: number
  readonly kicker?: boolean
  /** The drawing prints it in capitals: the text is measured so. */
  readonly upper?: boolean
  readonly lineGap?: number
  /** A Riso doubled title: `size` is the big one, `doubled.small` the size of a very long one. */
  readonly doubled?: { readonly big: number; readonly small: number }
}

/** A millimetre of the sheet, in points. */
const MM = 72 / 25.4
const TRIM_MM = 210
const TRIM_PT = TRIM_MM * MM
const PAGE_PT = TRIM_PT

const mm = (width: number, height: number) => ({ width: width * MM, height: height * MM })
/** A box given in percent of the trim, as the page templates give theirs. */
const pct = (width: number, height: number) => ({
  width: (width / 100) * TRIM_PT,
  height: (height / 100) * TRIM_PT,
})

type Field = 'title' | 'subtitle'

/** The covers of spec 53, P11: their boxes are the layout's own (the date keeps 42 pt under the title). */
const designedCover = (
  style: 'classique' | 'noir' | 'planche',
  subtitle: TextSpec['role'],
): Readonly<Record<Field, TextSpec>> => {
  const layout = frontCoverLayoutOf(BOOK_STYLE_DEFS[style])!
  const box = pct(layout.title.w, layout.title.h)
  return {
    title: { role: 'title', ...box, size: layout.titleSize, floor: layout.titleMin },
    subtitle: {
      role: subtitle,
      width: box.width,
      height: 42,
      size: layout.subtitleSize,
      floor: layout.subtitleMin,
    },
  }
}

const COVER: Readonly<Record<BookStyle, Readonly<Record<Field, TextSpec | null>>>> = {
  // `plain`: the title in a 76 % x 14 % box, the cover photograph or not. The magazine is measured in its own photographic
  // layout (84 % x 22 %), the one a book with a cover photograph draws; the plain one is its fallback.
  classique: designedCover('classique', 'body'),
  souvenir: {
    title: { role: 'title', ...pct(76, 14), size: 32, floor: 14 },
    subtitle: { role: 'body', width: pct(76, 0).width, height: 24, size: 12, floor: 11 },
  },
  magazine: {
    title: { role: 'title', ...pct(84, 22), size: 60, floor: 24 },
    subtitle: {
      role: 'authors',
      width: pct(84, 0).width,
      height: 30,
      size: 9,
      floor: 9,
      kicker: true,
    },
  },
  noir: designedCover('noir', 'authors'),
  planche: designedCover('planche', 'authors'),
  gazette: {
    // The headline on a cover with a lead photograph (the strictest); the strapline above it is one line of 9 pt.
    title: { role: 'title', ...mm(180, 31), size: 34, floor: 16 },
    subtitle: { role: 'authors', ...mm(180, 9), size: 9, floor: 6.5 },
  },
  collection: {
    title: { role: 'title', ...mm(120, 60), size: 60, floor: 20, upper: true },
    subtitle: { role: 'authors', ...mm(178, 10), size: 11, floor: 9 },
  },
  riso: {
    // The cover's doubled title (`drawDuotoneCover`); the title page (182 x 70 mm, 48/28) has a taller box, so 'overflow' here is safe for both and 'smaller' may be conservative there.
    title: { role: 'title', ...mm(182, 56), size: 52, floor: 12, doubled: { big: 52, small: 28 } },
    subtitle: { role: 'authors', ...mm(140, 14), size: 11, floor: 8 },
  },
}

/** A chapter's opening, per opener: `null` is a text the opener does not draw in a box of its own. */
const CHAPTER: Readonly<Record<BookStyle, Readonly<Record<Field, TextSpec | null>>>> = {
  classique: {
    title: { role: 'title', width: pct(60, 0).width, height: 70, size: 26, floor: 14 },
    subtitle: { role: 'body', width: pct(60, 0).width, height: 30, size: 11, floor: 11 },
  },
  souvenir: {
    title: { role: 'title', width: pct(60, 0).width, height: 70, size: 26, floor: 14 },
    subtitle: { role: 'body', width: pct(60, 0).width, height: 30, size: 11, floor: 11 },
  },
  magazine: {
    // Loud: a bigger title, the subtitle in capitals.
    title: { role: 'title', width: pct(60, 0).width, height: 70, size: 36, floor: 14 },
    subtitle: {
      role: 'authors',
      width: pct(60, 0).width,
      height: 30,
      size: 11,
      floor: 11,
      kicker: true,
    },
  },
  noir: {
    title: { role: 'title', ...mm(150, 18), size: 32, floor: 14 },
    subtitle: { role: 'authors', ...mm(150, 30), size: 12, floor: 9 },
  },
  planche: {
    title: {
      role: 'authors',
      ...pct(BOOK_TEMPLATES.contactSheet.texts[1]!.w, BOOK_TEMPLATES.contactSheet.texts[1]!.h),
      size: 17,
      floor: 9,
    },
    // The subtitle shares a box with the count of views: not measured on its own.
    subtitle: null,
  },
  gazette: {
    title: { role: 'title', ...mm(184.8, 28), size: 40, floor: 20 },
    // The subtitle is the right end of a one-line band.
    subtitle: null,
  },
  collection: {
    title: { role: 'title', ...mm(182, 54), size: 60, floor: 20, upper: true },
    subtitle: { role: 'authors', ...mm(182, 12), size: 12, floor: 9 },
  },
  riso: {
    title: { role: 'title', ...mm(182, 44), size: 56, floor: 12, doubled: { big: 56, small: 38 } },
    subtitle: { role: 'body', ...mm(182, 10), size: 11, floor: 8 },
  },
}

/**
 * The covers and openers a style does not draw by default (spec 49, PR 2): the style whose box a chosen `cover` or `opener`
 * reuses, or its own table. A chosen value the style draws natively keeps the style's own entry (`COVER[style]`).
 */
const COVER_OF_KIND: Readonly<
  Record<BookCover, BookStyle | Readonly<Record<Field, TextSpec | null>>>
> = {
  // Spec 53, P11 redesigned a style's own cover only: a plain, cloth or film cover picked over another style keeps the old
  // drawing of `draw/covers.ts`, so it keeps the old boxes too.
  plain: {
    title: { role: 'title', ...pct(76, 14), size: 32, floor: 14 },
    subtitle: { role: 'body', width: pct(76, 0).width, height: 24, size: 12, floor: 9 },
  },
  photoFull: 'magazine',
  cloth: {
    title: { role: 'title', ...mm(170, 36), size: 40, floor: 14 },
    subtitle: { role: 'authors', ...mm(170, 20), size: 13, floor: 10 },
  },
  roll: {
    title: { role: 'title', ...mm(168, 34), size: 36, floor: 14 },
    subtitle: { role: 'authors', ...mm(168, 14), size: 12, floor: 9 },
  },
  masthead: 'gazette',
  flatColour: 'collection',
  duotone: 'riso',
  // The giant title leaves the corner of the small photograph free; the subtitle sits left of it.
  typeBig: {
    title: { role: 'title', ...mm(182, 124), size: 110, floor: 14 },
    subtitle: { role: 'body', ...mm(120, 16), size: 12, floor: 9 },
  },
  // The title is the "Nom" line of the card; the subtitle (the date) is under the card.
  cahier: {
    title: { role: 'title', ...mm(95, 18), size: 17, floor: 11 },
    subtitle: { role: 'body', ...mm(138, 12), size: 10, floor: 8 },
  },
}

const OPENER_OF_KIND: Readonly<
  Record<BookChapterOpener, BookStyle | Readonly<Record<Field, TextSpec | null>>>
> = {
  centered: 'classique',
  glassine: 'noir',
  contact: 'planche',
  bandeau: 'gazette',
  series: 'collection',
  flat: 'riso',
  hour: {
    title: { role: 'title', ...mm(182, 22), size: 40, floor: 14 },
    subtitle: { role: 'body', ...mm(182, 16), size: 11, floor: 9 },
  },
  tab: {
    title: { role: 'title', ...mm(160, 34), size: 40, floor: 14 },
    subtitle: { role: 'body', ...mm(160, 12), size: 11, floor: 9 },
  },
}

/** What a book is drawn with beyond its style's own cover and opener: `resolveStyleDef`'s answer, as far as texts go. */
export interface TextLook {
  readonly cover: BookCover
  readonly chapterOpener: BookChapterOpener
}

/** A box borrowed from another style or typed: the drawing never sets body text under the style's own minimum, nor does the proof. */
const withStyleFloor = (
  table: Readonly<Record<Field, TextSpec | null>>,
  style: BookStyle,
): Readonly<Record<Field, TextSpec | null>> => {
  const min = BOOK_STYLE_DEFS[style].minBodySize
  const lift = (spec: TextSpec | null): TextSpec | null =>
    spec === null || spec.role === 'title'
      ? spec
      : { ...spec, size: Math.max(spec.size, min), floor: Math.max(spec.floor, min) }
  return { title: lift(table.title), subtitle: lift(table.subtitle) }
}

const coverTable = (style: BookStyle, look: TextLook | undefined) => {
  if (look === undefined || look.cover === BOOK_STYLE_DEFS[style].cover) return COVER[style]
  const kind = COVER_OF_KIND[look.cover]
  return withStyleFloor(typeof kind === 'string' ? COVER[kind] : kind, style)
}

const chapterTable = (style: BookStyle, look: TextLook | undefined) => {
  if (look === undefined || look.chapterOpener === BOOK_STYLE_DEFS[style].chapterOpener)
    return CHAPTER[style]
  const kind = OPENER_OF_KIND[look.chapterOpener]
  return withStyleFloor(typeof kind === 'string' ? CHAPTER[kind] : kind, style)
}

const textTemplateBox = (template: TemplateId, index: number) => {
  const box = BOOK_TEMPLATES[template].texts[index]!
  return pct(box.w, box.h)
}

/** The heading of the thanks page. */
const thanksTitle = (style: BookStyle): TextSpec => {
  switch (style) {
    case 'riso':
      return { role: 'title', ...mm(182, 14), size: 20, floor: 12 }
    case 'gazette':
      return { role: 'title', ...mm(184.8, 30), size: 28, floor: 14 }
    case 'collection':
      return { role: 'title', ...pct(70, 6), size: 18, floor: 12 }
    default:
      // THANKS_HEADING of `bookThanks`.
      return { role: 'title', ...mm(172, 26), size: 28, floor: 12 }
  }
}

/** A box in millimetres of the cut page. */
export interface BoxMm {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

/**
 * Where the host's `back` (the fourth of the printer cover) and `endNote` (the last page, above the mention) are drawn, per
 * style, in millimetres: the drawing and the measure read the same table. They sit in the room each style's page leaves.
 */
const HOST_BOXES_MM: Readonly<Record<'back' | 'endNote', Readonly<Record<BookStyle, BoxMm>>>> = {
  back: {
    classique: { x: 31.5, y: 159.6, w: 147, h: 18.9 },
    souvenir: { x: 31.5, y: 159.6, w: 147, h: 18.9 },
    magazine: { x: 31.5, y: 159.6, w: 147, h: 18.9 },
    noir: { x: 31.5, y: 159.6, w: 147, h: 18.9 },
    planche: { x: 31.5, y: 159.6, w: 147, h: 18.9 },
    collection: { x: 31.5, y: 159.6, w: 147, h: 18.9 },
    // In place of the three small ads, in a frame of their own.
    gazette: { x: 15, y: 142, w: 180, h: 34 },
    riso: { x: 14, y: 140, w: 182, h: 9 },
  },
  endNote: {
    classique: { x: 31.5, y: 37, w: 147, h: 40 },
    souvenir: { x: 31.5, y: 37, w: 147, h: 40 },
    magazine: { x: 31.5, y: 37, w: 147, h: 40 },
    noir: { x: 31.5, y: 37, w: 147, h: 40 },
    planche: { x: 31.5, y: 37, w: 147, h: 40 },
    collection: { x: 31.5, y: 37, w: 147, h: 40 },
    // Between the double rule under the sign-off and the notes.
    gazette: { x: 15, y: 64, w: 180, h: 18 },
    // Under the doubled goodbye; the notes move down to make room when there is one.
    riso: { x: 14, y: 100, w: 182, h: 26 },
  },
}
export const hostBoxMm = (style: BookStyle, key: 'back' | 'endNote'): BoxMm =>
  HOST_BOXES_MM[key][style]

/** The face of the dedication: an italic where the style has one, else its body face. */
export const dedicationRole = (style: BookStyle): 'body' | 'authors' | 'caption' =>
  style === 'noir' ? 'authors' : style === 'gazette' ? 'caption' : 'body'

/** The closing note of the last page (`body`: the style's smallest body size at the floor). */
const endNote = (style: BookStyle): TextSpec => {
  const box = hostBoxMm(style, 'endNote')
  return {
    role: 'body',
    ...mm(box.w, box.h),
    size: 11,
    floor: Math.max(7, BOOK_STYLE_DEFS[style].minBodySize),
    lineGap: style === 'gazette' ? 1 : 3,
  }
}

/** The fourth of the printer cover. */
const backText = (style: BookStyle): TextSpec => {
  const box = hostBoxMm(style, 'back')
  // The Gazette's back is a frame with a margin of 2.4 mm.
  const inner = style === 'gazette' ? 4.8 : 0
  return {
    role: 'body',
    ...mm(box.w - inner, box.h - inner),
    size: style === 'riso' ? 9 : style === 'gazette' ? 11 : 10,
    floor: Math.max(7, BOOK_STYLE_DEFS[style].minBodySize),
    lineGap: style === 'gazette' ? 1 : 0,
  }
}

/** The dedication: centred italic text in the box of the page, the signature has a line of its own. */
const dedication = (style: BookStyle): TextSpec => ({
  role: dedicationRole(style),
  ...textTemplateBox('dedication', 0),
  size: 15,
  floor: Math.max(9, BOOK_STYLE_DEFS[style].minBodySize),
  lineGap: 4,
})

/** The text of a page of the host's own: the title shrinks to fit its line, the body is what is measured. */
const textPage = (style: BookStyle): TextSpec => ({
  role: 'body',
  ...textTemplateBox('textPage', 1),
  size: 12,
  floor: Math.max(8, BOOK_STYLE_DEFS[style].minBodySize),
  lineGap: 3,
})

/** The signature under the dedication: one line of its own, in capitals where the style is loud. */
const dedicationSignature = (style: BookStyle): TextSpec => {
  const min = BOOK_STYLE_DEFS[style].minBodySize
  return {
    role: 'authors',
    ...textTemplateBox('dedication', 1),
    size: Math.max(11, min),
    floor: Math.max(8, min),
    ...(BOOK_STYLE_DEFS[style].loud ? { kicker: true } : {}),
  }
}

/** The title of a page of the host's own: centred over the text, a larger size where the style is loud. */
const textPageTitle = (style: BookStyle): TextSpec => ({
  role: 'title',
  ...textTemplateBox('textPage', 0),
  size: BOOK_STYLE_DEFS[style].loud ? 30 : 22,
  floor: 14,
})

const CHAPTER_KEY = /^chapter:(\d+):(title|subtitle)$/

/**
 * The spec of a text of the book, by the key `BookFits` and the proof use, or `null` when the book draws it in no box of
 * its own. `null` is read as "fits".
 */
export const hostTextSpec = (style: BookStyle, key: string, look?: TextLook): TextSpec | null => {
  if (key === 'title' || key === 'subtitle') return coverTable(style, look)[key]
  if (key === 'thanksTitle') return thanksTitle(style)
  if (key === 'endNote') return endNote(style)
  if (key === 'back') return backText(style)
  if (key === 'dedication') return dedication(style)
  if (key === 'dedicationSignature') return dedicationSignature(style)
  if (key.startsWith('textPage:')) return textPage(style)
  if (key.startsWith('textPageTitle:')) return textPageTitle(style)
  const chapter = CHAPTER_KEY.exec(key)
  if (chapter !== null) return chapterTable(style, look)[chapter[2] as Field]
  return null
}

/**
 * The caption of the photograph in slot `slotIndex` of `template`, in the box `captionLayout` gives it (percent of the slot, the box the
 * drawing writes it in). The size, floor and face are the ones the style draws its captions with.
 */
export const captionSpec = (
  style: BookStyle,
  template: TemplateId,
  slotIndex: number,
  box: { readonly w: number; readonly h: number },
): TextSpec => {
  const def = BOOK_STYLE_DEFS[style]
  const slot = slotForStyle(def, template, slotIndex)
  const slotW = (slot.w / 100) * PAGE_PT * BOOK_TEMPLATES[template].span
  const slotH = (slot.h / 100) * PAGE_PT
  const width = (box.w / 100) * slotW
  const height = (box.h / 100) * slotH
  const large = slotW >= 0.5 * PAGE_PT
  if (isHeroTemplate(template)) return { role: 'body', width, height, size: 14, floor: 8 }
  switch (def.captionStyle) {
    case 'gel':
      // The floor stays 7 here: the print gives a longer caption the room it takes, so no draft starts to block.
      return {
        role: 'caption',
        width,
        height,
        size: (large ? GEL_PEN.large : GEL_PEN.small).size,
        floor: 7,
      }
    case 'byline':
      return { role: 'caption', width, height, size: 12.5, floor: 8 }
    case 'frameNo':
      return { role: 'body', width, height, size: large ? 11 : 8, floor: 6 }
    case 'stickerNo':
      return { role: 'body', width, height, size: 11, floor: 7 }
    default:
      break
  }
  if (def.mount === 'duotone') return { role: 'title', width, height, size: 18, floor: 9 }
  // Under a photograph on a page of several.
  if (writesUnderGrid(style, template))
    return { role: 'body', width, height, size: GRID_CAPTION.size, floor: GRID_CAPTION.floor }
  if (def.mount === 'polaroid' && template !== 'wide')
    return { role: 'body', width, height, size: 16, floor: 6 }
  return { role: 'body', width, height, size: 11, floor: 7 }
}
