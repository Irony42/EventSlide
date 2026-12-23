import type { GuestbookEntryId, PhotoId } from '../shared/ids'
import { captionLayout, PAGE_PT } from './bookCaptionLayout'
import type { BookStyle } from './bookOptionsV2'
import type { BookPlan } from './bookPlan'
import { BOOK_MAX_CROP } from './bookTemplates'

/**
 * La Gazette's section opening, set as a front page (spec 53, P14): the lead photograph across the page, the facts
 * of the section under its headline, and columns of words the book already shows elsewhere (the captions of the
 * section's other photographs, then the section's share of the guest book). A landscape photograph runs the full
 * width with three columns under it; an upright one stands on the left with one column beside it; without a word to
 * print, the photograph takes the room. The PDF and the host's preview both place from here, in millimetres of the
 * 210 mm page.
 */

export interface LeadBox {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

/** The page's fixed furniture, above the photograph. */
export const LEAD_PAGE = {
  left: 12.6,
  width: 184.8,
  bottom: 197.4,
  headline: { x: 12.6, y: 27, w: 184.8, h: 16.5 },
  dek: { x: 12.6, y: 44, w: 184.8, h: 5.5 },
  photoTop: 52,
} as const

const PT = 210 / PAGE_PT // millimetres in a point
/** The white border around the print, and the lines under it (the credit of 14 pt, the caption of 30 pt, 3 pt apart). */
export const LEAD_FRAME = 1.6
const BYLINE_PT = 14
const CAPTION_PT = 30
const GAP_PT = 3

/** The room kept for the columns under a landscape photograph, at least. */
const COLUMNS_MIN_H = 24
/** What the columns come down to when that gets a landscape photograph the whole width: two short words still fit. */
const COLUMNS_TIGHT_H = 13
const COLUMNS_GAP = 4
/** The least width of the column beside an upright photograph, and the space before it. */
const SIDE_W = 58
const SIDE_GAP = 5
/** Under this aspect (width over height) the photograph is upright enough to stand beside its column. */
export const LEAD_UPRIGHT_UNDER = 1.15

/** The words' size in points: the single column beside a photograph is set larger than the three under one. */
export const columnSizePt = (count: number): number => (count === 1 ? 11.5 : 10)
export const COLUMN_GUTTER_MM = 4
/** Between a word and its signature, and after the signature before the next word (a hairline sits in it). */
export const SIGNATURE_GAP_MM = 0.6
export const WORD_GAP_MM = 3.4
/** The estimate of a line: a glyph's share of the size and the leading, both on the wide side. */
const GLYPH_EM = 0.55
const LEADING = 1.24
/** The signature is set smaller than the message. */
export const SIGNATURE_SIZE_PT = 8.5
const MAX_ITEMS = 9

export interface LeadWord {
  readonly text: string
  readonly author: string | null
}

export interface PlacedWord extends LeadWord {
  readonly column: number
}

export interface LeadLayout {
  /** The print itself, inside its white frame; `null` when the page has no photograph. */
  readonly photo: LeadBox | null
  /** The width the frame and its two lines are centred in. */
  readonly area: LeadBox
  readonly byline: LeadBox | null
  readonly caption: LeadBox | null
  readonly columns: (LeadBox & { readonly count: 1 | 2 | 3 }) | null
}

export interface Lead extends LeadLayout {
  /** The words the columns carry, whole, each with the column it is set in, in the order to set them. */
  readonly words: readonly PlacedWord[]
}

const leadLayout = (
  aspect: number | null,
  hasCaption: boolean,
  withColumns: boolean,
): LeadLayout => {
  const { left, width, bottom, photoTop } = LEAD_PAGE
  if (aspect === null) {
    return {
      photo: null,
      area: { x: left, y: photoTop, w: width, h: 0 },
      byline: null,
      caption: null,
      columns: withColumns
        ? { x: left, y: photoTop, w: width, h: bottom - photoTop, count: 3 }
        : null,
    }
  }
  const upright = aspect < LEAD_UPRIGHT_UNDER
  const beside = withColumns && upright
  const areaW = beside ? width - SIDE_W - SIDE_GAP : width
  const captionH = hasCaption ? (GAP_PT + CAPTION_PT) * PT : 0
  const under = LEAD_FRAME + (GAP_PT + BYLINE_PT) * PT + captionH
  const maxW = areaW - 2 * LEAD_FRAME
  const heightLeft = bottom - photoTop - LEAD_FRAME - under
  let maxH = heightLeft
  if (withColumns && !upright) {
    // The height from which the print, cut to the ceiling, runs the whole width.
    const fullWidth = (maxW * (1 - BOOK_MAX_CROP)) / aspect
    maxH = Math.max(
      heightLeft - COLUMNS_GAP - COLUMNS_MIN_H,
      Math.min(fullWidth, heightLeft - COLUMNS_GAP - COLUMNS_TIGHT_H),
    )
  }
  // The print fills the room, cut no further than the book's crop ceiling, whole beyond it.
  const shape = Math.min(
    Math.max(maxW / maxH, aspect * (1 - BOOK_MAX_CROP)),
    aspect / (1 - BOOK_MAX_CROP),
  )
  const w = Math.min(maxW, maxH * shape)
  const h = w / shape
  // Beside its column the print keeps to the left margin and the column takes what it leaves.
  const x = beside ? left + LEAD_FRAME : left + (areaW - w) / 2
  const photo = { x, y: photoTop + LEAD_FRAME, w, h }
  const printW = w + 2 * LEAD_FRAME
  const bylineY = photo.y + h + LEAD_FRAME + GAP_PT * PT
  const under_ = beside ? printW : areaW
  const byline = { x: left, y: bylineY, w: under_, h: BYLINE_PT * PT }
  const caption = hasCaption
    ? { x: left, y: byline.y + byline.h + GAP_PT * PT, w: under_, h: CAPTION_PT * PT }
    : null
  const below = byline.y + byline.h + captionH + COLUMNS_GAP
  const columns = !withColumns
    ? null
    : beside
      ? {
          x: left + printW + SIDE_GAP,
          y: photoTop,
          w: width - printW - SIDE_GAP,
          h: bottom - photoTop,
          count: 1 as const,
        }
      : { x: left, y: below, w: width, h: bottom - below, count: 3 as const }
  return {
    photo,
    area: { x: left, y: photoTop, w: areaW, h: bottom - photoTop },
    byline,
    caption,
    columns,
  }
}

/** The height a word takes in a column `widthMm` wide at `size` points: its paragraphs, its signature and the space after. */
const heightOf = (word: LeadWord, widthMm: number, size: number): number => {
  const widthPt = (widthMm / 210) * PAGE_PT
  const linesAt = (text: string, at: number): number => {
    const length = Math.ceil((text.length * at * GLYPH_EM) / widthPt)
    // A wrapped line rarely ends flush: one more line for a paragraph longer than one.
    return length > 1 ? length + 1 : 1
  }
  const lines = word.text
    .split('\n')
    .filter((line) => line.trim() !== '')
    .reduce((sum, paragraph) => sum + linesAt(paragraph, size), 0)
  const signature =
    word.author === null
      ? 0
      : linesAt(`— ${word.author}`, SIGNATURE_SIZE_PT) * SIGNATURE_SIZE_PT * LEADING * PT +
        SIGNATURE_GAP_MM
  return lines * size * LEADING * PT + signature + WORD_GAP_MM
}

/**
 * The words that fit the columns, whole: each is set in the emptiest column or left out, never cut nor split between
 * two columns.
 */
export const placeWords = (
  words: readonly LeadWord[],
  box: LeadBox & { readonly count: number },
): readonly PlacedWord[] => {
  const columnW = (box.w - COLUMN_GUTTER_MM * (box.count - 1)) / box.count
  const size = columnSizePt(box.count)
  const used = Array.from({ length: box.count }, () => 0)
  const placed: PlacedWord[] = []
  for (const word of words) {
    if (placed.length >= MAX_ITEMS) break
    const column = used.indexOf(Math.min(...used))
    const height = heightOf(word, columnW, size)
    // The space after the last word of a column need not fit.
    if (used[column]! + height - WORD_GAP_MM > box.h) continue
    used[column] = used[column]! + height
    placed.push({ ...word, column })
  }
  return placed
}

/** The page: its layout and the words it prints. With no word that fits, the photograph takes the columns' room. */
export const composeLead = (
  aspect: number | null,
  hasCaption: boolean,
  candidates: readonly LeadWord[],
): Lead => {
  const withColumns = candidates.length > 0 ? leadLayout(aspect, hasCaption, true) : null
  const columns = withColumns?.columns
  const words = columns ? placeWords(candidates, columns) : []
  if (withColumns !== null && columns && words.length > 0) {
    // Fewer words than columns: they share the width rather than leave columns empty.
    if (words.length < columns.count) {
      const narrower = { ...columns, count: words.length === 1 ? (1 as const) : (2 as const) }
      const again = placeWords(words, narrower)
      if (again.length === words.length) return { ...withColumns, columns: narrower, words: again }
    }
    return { ...withColumns, words }
  }
  return { ...leadLayout(aspect, hasCaption, false), words: [] }
}

export type LeadSource =
  | { readonly kind: 'caption'; readonly photoId: PhotoId }
  | { readonly kind: 'message'; readonly messageId: GuestbookEntryId }

/** The pages of a section, its opening left out: up to the next opening, the missions or the favourites. */
const sectionPages = (plan: BookPlan, index: number): BookPlan['pages'] => {
  const out: BookPlan['pages'][number][] = []
  let current = -1
  for (const page of plan.pages) {
    if (page.template === 'favourites' || page.missionId !== undefined) break
    if (page.chapter !== undefined && page.chapter !== current) current = page.chapter
    if (current === index && page.template !== 'chapter') out.push(page)
  }
  return out
}

/** The share of section `index` among `sections` of a list kept in order: every item goes to one section only. */
const shareOf = <T>(items: readonly T[], index: number, sections: number): readonly T[] =>
  items.slice(
    Math.floor((index * items.length) / sections),
    Math.floor(((index + 1) * items.length) / sections),
  )

/**
 * Where the columns of section `index` may take their words from, in order: the captions of the section's other
 * photographs that the book prints under them (the caller drops those that have none, or that the host hid), then the
 * section's share of the messages the guest book prints.
 */
export const leadSources = (
  plan: BookPlan,
  style: BookStyle,
  index: number,
): readonly LeadSource[] => {
  const captions = sectionPages(plan, index).flatMap((page) =>
    page.slots.flatMap((slot, i): LeadSource[] =>
      captionLayout(style, page.template, i, true).caption !== null
        ? [{ kind: 'caption', photoId: slot.photoId }]
        : [],
    ),
  )
  const messages = plan.pages.flatMap((page) =>
    page.template === 'messages' ? (page.messageIds ?? []) : [],
  )
  return [
    ...captions,
    ...shareOf(messages, index, Math.max(1, plan.chapters.length)).map((messageId): LeadSource => ({
      kind: 'message',
      messageId,
    })),
  ]
}
