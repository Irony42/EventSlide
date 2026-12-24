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
/** The room of the lead's caption, at least; a caption taller than that at its smallest size gets what it needs. */
const CAPTION_PT = 30
const CAPTION_FLOOR_PT = 8
const CAPTION_SIZE_PT = 12.5
const CAPTION_TURNS = 4
const GAP_PT = 3

/** The room kept for the columns under a landscape photograph, at least. */
const COLUMNS_MIN_H = 24
/** What the columns come down to when that gets a landscape photograph the whole width: two short words still fit. */
const COLUMNS_TIGHT_H = 13
const COLUMNS_GAP = 4
/** The least width of the column beside an upright photograph, and the space before it. */
const SIDE_W = 58
const SIDE_GAP = 5
/** The least width of an upright photograph's place: its caption keeps a readable line under a very narrow print. */
const PRINT_MIN_W = 70
/** Under this aspect (width over height) the photograph is upright enough to stand beside its column. */
export const LEAD_UPRIGHT_UNDER = 1.15

/** The words' size in points: the single column beside a photograph is set larger than the three under one. */
export const columnSizePt = (count: number): number => (count === 1 ? 11.5 : 10)
export const COLUMN_GUTTER_MM = 4
/** From the hairline that opens the columns down to the first word. */
export const COLUMN_TOP_MM = 2
/** Between a word and its signature, and after the signature before the next word (a hairline sits in it). */
export const SIGNATURE_GAP_MM = 0.6
export const WORD_GAP_MM = 3.4
/** The signature is set smaller than the message. */
export const SIGNATURE_SIZE_PT = 8.5
/**
 * A word is measured in a column this much narrower than the one it is drawn in: the browser of the preview may wrap a
 * line earlier than the PDF.
 */
const WRAP_SHARE = 0.96
const MAX_ITEMS = 9

export interface LeadWord {
  readonly text: string
  readonly author: string | null
  /** The photograph whose caption this is; none for a message of the guest book. */
  readonly photoId?: PhotoId | undefined
}

/**
 * The height `text` takes, wrapped in `width` points at `size` points, in the face of `role`: the renderer's own
 * measure, so capitals, wide letters and every language are counted as drawn.
 */
export type LeadMeasure = (request: {
  readonly text: string
  readonly role: 'body' | 'authors' | 'caption'
  readonly size: number
  readonly width: number
}) => number

export interface PlacedWord extends LeadWord {
  readonly column: number
}

export interface LeadColumns extends LeadBox {
  readonly count: 1 | 2 | 3
  /** The size of the words and of their signatures, in points. */
  readonly size: number
  readonly signatureSize: number
}

export interface LeadLayout {
  /** The headline and the line of facts under it. */
  readonly headline: LeadBox
  readonly dek: LeadBox
  /** The white border around the print. */
  readonly frame: number
  /** The print itself, inside its white frame; `null` when the page has no photograph. */
  readonly photo: LeadBox | null
  /** The width the frame and its two lines are centred in. */
  readonly area: LeadBox
  readonly byline: LeadBox | null
  readonly caption: LeadBox | null
  /** The size the caption fits its box at, in points: the preview sets it, so that no line of it is cut there. */
  readonly captionSize: number
  readonly columns: LeadColumns | null
}

export interface Lead extends LeadLayout {
  /** The words the columns carry, whole, each with the column it is set in, in the order to set them. */
  readonly words: readonly PlacedWord[]
}

const columnsIn = (box: LeadBox, count: 1 | 2 | 3): LeadColumns => ({
  ...box,
  count,
  size: columnSizePt(count),
  signatureSize: SIGNATURE_SIZE_PT,
})

const furniture = {
  headline: LEAD_PAGE.headline,
  dek: LEAD_PAGE.dek,
  frame: LEAD_FRAME,
  captionSize: CAPTION_SIZE_PT,
}

const layoutWith = (aspect: number | null, captionPt: number, withColumns: boolean): LeadLayout => {
  const hasCaption = captionPt > 0
  const { left, width, bottom, photoTop } = LEAD_PAGE
  if (aspect === null) {
    return {
      ...furniture,
      photo: null,
      area: { x: left, y: photoTop, w: width, h: 0 },
      byline: null,
      caption: null,
      columns: withColumns
        ? columnsIn({ x: left, y: photoTop, w: width, h: bottom - photoTop }, 3)
        : null,
    }
  }
  const upright = aspect < LEAD_UPRIGHT_UNDER
  const beside = withColumns && upright
  const areaW = beside ? width - SIDE_W - SIDE_GAP : width
  const captionH = hasCaption ? (GAP_PT + captionPt) * PT : 0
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
  const printW = w + 2 * LEAD_FRAME
  const placeW = Math.max(printW, PRINT_MIN_W)
  const photo = { x: beside ? x + (placeW - printW) / 2 : x, y: photoTop + LEAD_FRAME, w, h }
  const bylineY = photo.y + h + LEAD_FRAME + GAP_PT * PT
  const under_ = beside ? placeW : areaW
  const byline = { x: left, y: bylineY, w: under_, h: BYLINE_PT * PT }
  const caption = hasCaption
    ? { x: left, y: byline.y + byline.h + GAP_PT * PT, w: under_, h: captionPt * PT }
    : null
  const below = byline.y + byline.h + captionH + COLUMNS_GAP
  const columns = !withColumns
    ? null
    : beside
      ? columnsIn(
          {
            x: left + placeW + SIDE_GAP,
            y: photoTop,
            w: width - placeW - SIDE_GAP,
            h: bottom - photoTop,
          },
          1,
        )
      : columnsIn({ x: left, y: below, w: width, h: bottom - below }, 3)
  return {
    ...furniture,
    photo,
    area: { x: left, y: photoTop, w: areaW, h: bottom - photoTop },
    byline,
    caption,
    columns,
  }
}

/**
 * The layout that holds the lead's caption whole: capitals or wide letters may need more than the usual room, and the
 * print (whose width the caption follows) gives it.
 */
const leadLayout = (
  aspect: number | null,
  caption: string | null,
  withColumns: boolean,
  measure: LeadMeasure,
): LeadLayout => {
  let captionPt = caption === null ? 0 : CAPTION_PT
  let layout = layoutWith(aspect, captionPt, withColumns)
  // A taller caption can narrow the print, hence the caption: a few turns settle it (the least width bounds it).
  for (let turn = 0; turn < CAPTION_TURNS; turn += 1) {
    if (caption === null || layout.caption === null) break
    const needed = measure({
      text: caption,
      role: 'caption',
      size: CAPTION_FLOOR_PT,
      width: (layout.caption.w / 210) * PAGE_PT * WRAP_SHARE,
    })
    if (needed <= captionPt) break
    captionPt = needed
    layout = layoutWith(aspect, captionPt, withColumns)
  }
  if (caption === null || layout.caption === null) return layout
  const { w, h } = layout.caption
  let size = CAPTION_SIZE_PT
  const width = (w / 210) * PAGE_PT * WRAP_SHARE
  while (
    size > CAPTION_FLOOR_PT &&
    measure({ text: caption, role: 'caption', size, width }) * PT > h
  ) {
    size -= 0.5
  }
  return { ...layout, captionSize: size }
}

/** The height a word takes in a column: its text, its signature and the space after. */
const heightOf = (
  word: LeadWord,
  columns: LeadColumns,
  widthPt: number,
  measure: LeadMeasure,
): number => {
  const width = widthPt * WRAP_SHARE
  const text = measure({ text: word.text, role: 'body', size: columns.size, width })
  const signature =
    word.author === null
      ? 0
      : measure({
          text: `— ${word.author}`,
          role: 'authors',
          size: columns.signatureSize,
          width,
        }) *
          PT +
        SIGNATURE_GAP_MM
  return text * PT + signature + WORD_GAP_MM
}

/** A word as it is measured and drawn: its paragraphs, without the empty lines. */
const paragraphsOnly = (word: LeadWord): LeadWord => ({
  ...word,
  text: word.text
    .split('\n')
    .filter((line) => line.trim() !== '')
    .join('\n'),
})

/**
 * The words that fit the columns, whole: each is set in the emptiest column or left out, never cut nor split between
 * two columns.
 */
export const placeWords = (
  words: readonly LeadWord[],
  columns: LeadColumns,
  measure: LeadMeasure,
): readonly PlacedWord[] => {
  const columnW = (columns.w - COLUMN_GUTTER_MM * (columns.count - 1)) / columns.count
  const widthPt = (columnW / 210) * PAGE_PT
  const used = Array.from({ length: columns.count }, () => COLUMN_TOP_MM)
  const placed: PlacedWord[] = []
  for (const word of words.map(paragraphsOnly)) {
    if (placed.length >= MAX_ITEMS) break
    const column = used.indexOf(Math.min(...used))
    const height = heightOf(word, columns, widthPt, measure)
    // The space after the last word of a column need not fit.
    if (used[column]! + height - WORD_GAP_MM > columns.h) continue
    used[column] = used[column]! + height
    placed.push({ ...word, column })
  }
  return placed
}

/** The page: its layout and the words it prints. With no word that fits, the photograph takes the columns' room. */
export const composeLead = (
  aspect: number | null,
  /** The caption printed under the photograph itself. */
  caption: string | null,
  candidates: readonly LeadWord[],
  measure: LeadMeasure,
): Lead => {
  const withColumns = candidates.length > 0 ? leadLayout(aspect, caption, true, measure) : null
  const columns = withColumns?.columns
  const words = columns ? placeWords(candidates, columns, measure) : []
  if (withColumns !== null && columns && words.length > 0) {
    // Fewer words than columns: they share the width rather than leave columns empty.
    if (words.length < columns.count) {
      const narrower = columnsIn(columns, words.length === 1 ? 1 : 2)
      const again = placeWords(words, narrower, measure)
      if (again.length === words.length) return { ...withColumns, columns: narrower, words: again }
    }
    return { ...withColumns, words }
  }
  return { ...leadLayout(aspect, caption, false, measure), words: [] }
}

/** The shape (width over height) of the photograph an opening page holds; `null` when it holds none. */
export const leadAspect = (
  page: BookPlan['pages'][number],
  rows: ReadonlyMap<PhotoId, { readonly width: number; readonly height: number }>,
): number | null => {
  const slot = page.slots[0]
  const row = slot === undefined ? undefined : rows.get(slot.photoId)
  return row === undefined ? null : row.width / row.height
}

export type LeadSource =
  | { readonly kind: 'caption'; readonly photoId: PhotoId }
  | { readonly kind: 'message'; readonly messageId: GuestbookEntryId }

/**
 * The photographs of the page facing an opening whose caption the columns quote: it is printed once on the double page,
 * and under them only the name and the hour stay. `words` are the ones the columns carry.
 */
export const quotedOnFacing = (
  facing: BookPlan['pages'][number] | undefined,
  words: readonly LeadWord[],
): ReadonlySet<PhotoId> =>
  new Set(
    (facing?.slots ?? [])
      .map((slot) => slot.photoId)
      .filter((id) => words.some((word) => word.photoId === id)),
  )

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
  // Only the guest book's own pages carry ids.
  const messages = plan.pages.flatMap((page) => page.messageIds ?? [])
  return [
    ...captions,
    ...shareOf(messages, index, Math.max(1, plan.chapters.length)).map((messageId): LeadSource => ({
      kind: 'message',
      messageId,
    })),
  ]
}
