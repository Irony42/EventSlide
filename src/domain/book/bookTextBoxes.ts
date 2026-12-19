import type { BookStyle } from './bookOptionsV2'
import { slotForStyle } from './bookSlots'
import { BOOK_STYLE_DEFS } from './bookStyles'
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
  readonly noBreak?: boolean
  readonly kicker?: boolean
  /** The drawing prints it in capitals: the text is measured so. */
  readonly upper?: boolean
  readonly lineGap?: number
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

const COVER: Readonly<Record<BookStyle, Readonly<Record<Field, TextSpec | null>>>> = {
  // `plain`: the title in a 76 % x 14 % box, the cover photograph or not. The magazine is measured in its own photographic
  // layout (84 % x 22 %), the one a book with a cover photograph draws; the plain one is its fallback.
  classique: {
    title: { role: 'title', ...pct(76, 14), size: 32, floor: 14 },
    subtitle: { role: 'body', width: pct(76, 0).width, height: 24, size: 12, floor: 12 },
  },
  souvenir: {
    title: { role: 'title', ...pct(76, 14), size: 32, floor: 14 },
    subtitle: { role: 'body', width: pct(76, 0).width, height: 24, size: 12, floor: 12 },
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
  noir: {
    title: { role: 'title', ...mm(170, 36), size: 40, floor: 14 },
    subtitle: { role: 'authors', ...mm(170, 20), size: 13, floor: 10 },
  },
  planche: {
    title: { role: 'title', ...mm(168, 34), size: 36, floor: 14 },
    subtitle: { role: 'authors', ...mm(168, 14), size: 12, floor: 9 },
  },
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
    // The doubled title is laid out by `drawDoubledTitle` (its own wrapping and leading): not measured here yet.
    title: null,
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
    title: null,
    subtitle: { role: 'body', ...mm(182, 10), size: 11, floor: 8 },
  },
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
      return { role: 'title', ...textTemplateBox('thanks', 0), size: 20, floor: 12 }
  }
}

/** The closing note of the last page (`body`: the style's smallest body size at the floor). */
const endNote = (style: BookStyle): TextSpec => {
  const min = BOOK_STYLE_DEFS[style].minBodySize
  if (style === 'riso') return { role: 'body', ...mm(182, 60), size: 11, floor: 8, lineGap: 3 }
  return {
    role: 'body',
    ...textTemplateBox('end', 0),
    size: 11,
    floor: Math.max(7, min),
    lineGap: 3,
  }
}

const CHAPTER_KEY = /^chapter:(\d+):(title|subtitle)$/

/**
 * The spec of a text of the book, by the key `BookFits` and the proof use, or `null` when the book draws it in no box of
 * its own (yet: `back`, `dedication` and `textPage:<id>` get theirs with their pages, spec 47 PR 2c). `null` is read as
 * "fits".
 */
export const hostTextSpec = (style: BookStyle, key: string): TextSpec | null => {
  if (key === 'title' || key === 'subtitle') return COVER[style][key]
  if (key === 'thanksTitle') return thanksTitle(style)
  if (key === 'endNote') return endNote(style)
  const chapter = CHAPTER_KEY.exec(key)
  if (chapter !== null) return CHAPTER[style][chapter[2] as Field]
  return null
}

/**
 * The caption of the photograph in slot `slotIndex` of `template`, in the room `captionBox` leaves it (percent of the
 * slot, from `captionLayout`). The size, floor and face are the ones the style draws its captions with.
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
  // In the styles that put a byline or a chip above the caption, `captionLayout` gives the whole room: the caption itself
  // gets what the drawing leaves it.
  const room = (room: number) => ({ width, height: room })
  switch (def.captionStyle) {
    case 'gel':
      return { role: 'caption', width, height, size: large ? 15 : 10, floor: 7 }
    case 'byline':
      return { role: 'caption', ...room(30), size: 12.5, floor: 8 }
    case 'frameNo':
      return { role: 'body', ...room(large ? 26 : 16), size: large ? 11 : 8, floor: 6 }
    case 'stickerNo':
      return { role: 'body', ...room(22), size: 11, floor: 7 }
    default:
      break
  }
  if (def.mount === 'duotone') return { role: 'title', ...room(26), size: 18, floor: 9 }
  // A bar of 15 pt on the foot of a photograph on a page of several: 7 pt, 5 at the least.
  if (Math.abs(height - 15) < 0.01)
    return { role: 'body', width: width - 10, height: 10, size: 7, floor: 5 }
  return { role: 'body', width, height, size: 11, floor: 7 }
}
