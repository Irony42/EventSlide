import { chapterSubtitleText, chapterTitleText } from '../../../../domain/book/bookChapters'
import { FAVOURITE_MIN_HEARTS, stickerCellsOf, type PlanChapter, type PlanPage } from '../../../../domain/book/bookPlan'
import { COLLECTION_TOKENS, polaroidRotation } from '../../../../domain/book/bookStyles'
import { BOOK_TEMPLATES } from '../../../../domain/book/bookTemplates'
import type { PhotoId } from '../../../../domain/shared/ids'
import { MM, TRIM_PT, origin, drawText, noteOrnament, placeOf, toRect, type DrawContext, type Rect } from './context'
import { imageBox, imageFor } from './images'
import { sheetBox, textBox } from './furniture'
import type { PhotoExtras } from './photos'

/**
 * Collection (spec 46, 7.4): the album of stickers. Every photograph is a white sticker, a hair crooked, with
 * the yellow pastille of its real number (`photoNumbers`: the rank in the evening, with a hole where the selection
 * kept nothing), the first name and the hour under it; a loved one has a silver edge; a case can be left empty.
 */

const pad3 = (n: number): string => String(n).padStart(3, '0')

/** The number printed on a sticker: its rank among all the published photographs of the evening. */
export const stickerNumber = (ctx: DrawContext, id: PhotoId): string => {
  const rank = ctx.input.numbers.photoNumbers[id]
  return rank === undefined ? '' : pad3(rank)
}

/** The tilt of a sticker, in degrees: the polaroid hash scaled to at most 1.2. */
export const stickerTilt = (id: string): number => (polaroidRotation(id) / 4) * COLLECTION_TOKENS.tilt

const pastille = (ctx: DrawContext, at: Rect, text: string, size: number): void => {
  const { doc } = ctx
  doc.save().roundedRect(at.x, at.y, at.w, at.h, at.h / 2).fill(COLLECTION_TOKENS.yellow).restore()
  noteOrnament(ctx, 'pastille', at)
  drawText(ctx, text, { x: at.x + 1, y: at.y + (at.h - size * 1.2) / 2, w: at.w - 2, h: size * 1.25 }, {
    role: 'title',
    size,
    color: COLLECTION_TOKENS.navy,
    align: 'center',
    noBreak: true,
    minSize: 6,
  })
}

/** One sticker in a slot: the print whole on white, its label under it, the pastille on its corner. */
export const drawSticker = async (
  ctx: DrawContext,
  id: PhotoId,
  slot: Rect,
  extras: PhotoExtras,
  hero: boolean,
): Promise<void> => {
  const { doc, input } = ctx
  const pad = Math.min(2.2 * MM, 0.04 * Math.min(slot.w, slot.h))
  const size = hero ? 11 : 7.5
  const band = size * 1.25 + 6
  const loved = (input.plan.hearts[id] ?? 0) >= FAVOURITE_MIN_HEARTS
  const pas = hero ? { w: 17 * MM, h: 8 * MM, size: 16 } : { w: 10.5 * MM, h: 5 * MM, size: 9 }
  const place = placeOf(ctx, slot, hero, extras.caption !== null)
  const caption = place.room
  const avail: Rect = { x: slot.x, y: slot.y, w: slot.w - 2 * pad, h: Math.max(slot.h - pad - band - caption, 6 * MM) }
  const image = await imageFor(ctx, id, avail, 'contain')
  const photo = imageBox(image, avail)
  const w = photo.w + 2 * pad
  const h = photo.h + pad + band
  const frame: Rect = { x: slot.x + (slot.w - w) / 2, y: slot.y + (slot.h - caption - h) / 2, w, h }
  const cx = frame.x + frame.w / 2
  const cy = frame.y + frame.h / 2
  doc.save()
  doc.rotate(stickerTilt(id), { origin: [cx, cy] })
  doc.rect(frame.x, frame.y, frame.w, frame.h).fill(COLLECTION_TOKENS.sticker)
  if (loved) {
    const edge = hero ? 1.2 * MM : 0.7 * MM
    doc.save().rect(frame.x + edge / 2, frame.y + edge / 2, frame.w - edge, frame.h - edge).lineWidth(edge).strokeColor(COLLECTION_TOKENS.silver).stroke().restore()
  }
  noteOrnament(ctx, 'sticker', frame)
  doc.image(image.jpeg, frame.x + pad, frame.y + pad, { width: photo.w, height: photo.h })
  const label = [extras.author, extras.time].filter((part): part is string => part !== null).join('  ')
  drawText(ctx, label, { x: frame.x + pad, y: frame.y + pad + photo.h + 3, w: photo.w, h: size * 1.25 }, {
    role: 'authors',
    size,
    color: COLLECTION_TOKENS.navy,
    noBreak: true,
    minSize: 6,
  })
  pastille(ctx, { x: frame.x - 2 * MM, y: frame.y + 0.5 * MM, w: pas.w, h: pas.h }, stickerNumber(ctx, id), pas.size)
  doc.restore()
  if (place.box !== null && extras.caption !== null) {
    drawText(ctx, extras.caption, { x: slot.x, y: frame.y + frame.h + (caption - place.box.h), w: slot.w, h: place.box.h }, {
      role: 'body',
      size: 11,
      fit: true,
      minSize: 7,
      color: input.colours.ink,
      align: 'center',
    })
  }
}

/** A case still to fill: a pale square with its number and "not kept". */
const drawEmptyCase = (ctx: DrawContext, at: Rect, number: number): void => {
  const { doc, input } = ctx
  doc.save().rect(at.x, at.y, at.w, at.h).fill(COLLECTION_TOKENS.empty).restore()
  noteOrnament(ctx, 'empty', at)
  drawText(ctx, pad3(number), { x: at.x, y: at.y + at.h * 0.3, w: at.w, h: 24 }, {
    role: 'title',
    size: 20,
    color: COLLECTION_TOKENS.navy,
    align: 'center',
    noBreak: true,
    minSize: 8,
  })
  drawText(ctx, input.texts.emptyCase, { x: at.x + 4, y: at.y + at.h * 0.3 + 26, w: at.w - 8, h: 12 }, {
    role: 'body',
    size: 8,
    color: COLLECTION_TOKENS.navy,
    align: 'center',
    noBreak: true,
    minSize: 6,
  })
}

export const drawStickerPage = async (ctx: DrawContext, page: PlanPage): Promise<void> => {
  const { input, texts, mode } = ctx
  const cells = stickerCellsOf(page, input.numbers.photoNumbers)
  const numbers = cells.map((cell) => cell.number)
  if (numbers.length > 0) {
    drawText(
      ctx,
      input.texts.numbersRange(pad3(Math.min(...numbers)), pad3(Math.max(...numbers))),
      textBox(ctx, 'sticker6', 0),
      { role: 'title', size: 22, fit: true, minSize: 12, color: input.colours.ink },
    )
  }
  for (const [at, cell] of cells.entries()) {
    const slot = toRect(mode, BOOK_TEMPLATES.sticker6.slots[at]!)
    if (cell.kind === 'empty') {
      drawEmptyCase(ctx, slot, cell.number)
      continue
    }
    const i = cell.index
    await drawSticker(ctx, page.slots[i]!.photoId, slot, {
      caption: null,
      author: texts.authors[i] ?? null,
      mission: null,
      time: texts.times[i] ?? null,
      hearts: 0,
    }, false)
  }
}

// ----------------------------------------------------------------- opener --

/** The opening of a series: a band of the event's colour, the series and its name, its hours and how many stickers. */
export const drawSeries = (ctx: DrawContext, chapter: PlanChapter): void => {
  const { doc, input } = ctx
  const sheet = TRIM_PT + 2 * origin(ctx.mode)
  const band: Rect = { x: 0, y: 0, w: sheet, h: origin(ctx.mode) + 0.476 * TRIM_PT }
  doc.save().rect(band.x, band.y, band.w, band.h).fill(input.colours.accent).restore()
  noteOrnament(ctx, 'band', band)
  const at = (x: number, y: number, w: number, h: number): Rect => sheetBox(ctx, (x / 210) * 100, (y / 210) * 100, (w / 210) * 100, (h / 210) * 100)
  drawText(ctx, input.texts.series(chapter.index + 1), at(14, 14, 150, 12), {
    role: 'title',
    size: 20,
    color: input.colours.accentInk,
    noBreak: true,
    minSize: 12,
  })
  drawText(ctx, chapterTitleText(chapter.title, input.language).toUpperCase(), at(14, 30, 182, 54), {
    role: 'title',
    size: 60,
    fit: true,
    minSize: 20,
    color: input.colours.accentInk,
    valign: 'middle',
  })
  drawText(ctx, chapterSubtitleText(chapter, input.timeZone, input.language), at(14, 112, 182, 12), {
    role: 'authors',
    size: 12,
    fit: true,
    minSize: 9,
    color: input.colours.ink,
  })
  drawText(ctx, input.texts.stickersIn(chapter.photoCount), at(14, 132, 182, 10), {
    role: 'body',
    size: 11,
    fit: true,
    minSize: 9,
    color: input.colours.ink,
  })
}

// ------------------------------------------------------------- completion --

/** The progress bar's width, in percent of the sheet; the tally is printed beside it (web preview shares it). */
export const COMPLETION_TRACK = { w: 66 } as const

/** The closing tally: "Collection complete", a bar of what is stuck, then the thanks. */
export const drawCompletion = (ctx: DrawContext): void => {
  const { doc, input, texts } = ctx
  const kept = input.plan.selectedCount
  // What the book shows: the stickers it holds and the empty cases it draws (a capped run of holes is not counted).
  const outOf = kept + input.plan.pages.reduce((sum, page) => sum + (page.empties?.length ?? 0), 0)
  drawText(ctx, input.texts.collectionComplete.toUpperCase(), sheetBox(ctx, 7, 6, 86, 12), {
    role: 'title',
    size: 34,
    fit: true,
    minSize: 16,
    color: input.colours.ink,
  })
  // The bar takes the left of the row and the tally sits beside it, navy on paper: never over the fill edge.
  const track = sheetBox(ctx, 7, 21, COMPLETION_TRACK.w, 9)
  doc.save().rect(track.x, track.y, track.w, track.h).fill(COLLECTION_TOKENS.empty).restore()
  noteOrnament(ctx, 'track', track)
  doc.save().rect(track.x, track.y, outOf === 0 ? 0 : track.w * (kept / outOf), track.h).fill(COLLECTION_TOKENS.navy).restore()
  const label = sheetBox(ctx, 7 + COMPLETION_TRACK.w + 2, 21, 86 - COMPLETION_TRACK.w - 2, 9)
  drawText(ctx, `${kept} / ${outOf}`, { x: label.x, y: label.y + (label.h - 24) / 2, w: label.w, h: 26 }, {
    role: 'title',
    size: 22,
    color: COLLECTION_TOKENS.navy,
    noBreak: true,
    minSize: 12,
  })
  const named = texts.photographers
  const count = input.plan.photographers.length
  drawText(ctx, named.length > 0 ? input.texts.thanksTo(count) : input.texts.thanksAnonymous(count), sheetBox(ctx, 15, 36, 70, 6), {
    role: 'title',
    size: 18,
    fit: true,
    minSize: 12,
    color: input.colours.ink,
    align: 'center',
  })
  drawText(ctx, named.map((p) => `${p.name} (${p.photoCount})`).join('  ·  '), sheetBox(ctx, 13, 45, 74, 44), {
    role: 'body',
    size: 12,
    fit: true,
    minSize: 9,
    color: input.colours.ink,
    align: 'center',
    lineGap: 4,
  })
}

