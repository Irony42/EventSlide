import type { PlanChapter } from '../../../../domain/book/bookPlan'
import { chapterSubtitleWith, chapterTitleWith } from '../../../../domain/book/bookHostTexts'
import { chapterNumeral } from '../../../../domain/book/bookContents'
import { chapterHourOf, yearOf } from '../../../../domain/book/bookTypedTexts'
import type { PhotoId } from '../../../../domain/shared/ids'
import { MM, TRIM_PT, body, drawText, faceFor, origin, type DrawContext } from './context'
import { imageFor, putImage } from './images'
import { mmBox } from './riso'

/**
 * The two covers and the two chapter openers the host may choose and no style draws by default (spec 49, PR 2): the giant
 * title (`typeBig`), the school-notebook protector (`cahier`), the giant hour (`hour`) and the colour tab (`tab`). Every
 * box is the one `bookTextBoxes.ts` measures (`COVER_OF_KIND`, `OPENER_OF_KIND`): change both together. Millimetres of the cut page.
 */

const sheetOf = (ctx: DrawContext): number => TRIM_PT + 2 * origin(ctx.mode)

/** The whole sheet, bleed included, in a flat colour. */
const flood = (ctx: DrawContext, colour: string): void => {
  const size = sheetOf(ctx)
  ctx.doc.rect(0, 0, size, size).fill(colour)
}

const hairline = (ctx: DrawContext, x: number, y: number, w: number, colour: string, width = 0.4 * MM): void => {
  ctx.doc.save().moveTo(x, y).lineTo(x + w, y).lineWidth(width).strokeColor(colour).stroke().restore()
}

/** A cover with a very large title: the cover photograph small, outlined, at the lower right; the subtitle at the lower left. */
export const drawTypeBigCover = async (ctx: DrawContext, id: PhotoId | null): Promise<void> => {
  const { input } = ctx
  const colours = input.colours
  const title = id === null ? mmBox(ctx, 14, 14, 182, 150) : mmBox(ctx, 14, 14, 182, 124)
  drawText(ctx, input.cover.title, title, {
    role: 'title',
    size: 110,
    fit: true,
    minSize: 14,
    color: colours.ink,
  })
  const rule = mmBox(ctx, 14, 168, 28, 1)
  hairline(ctx, rule.x, rule.y, rule.w, colours.accent, 0.9)
  if (id !== null) {
    const photo = mmBox(ctx, 140, 146, 56, 37.3)
    putImage(ctx, await imageFor(ctx, id, photo, 'cover'), photo)
    ctx.doc.save().rect(photo.x, photo.y, photo.w, photo.h).lineWidth(0.4 * MM).strokeColor(colours.ink).stroke().restore()
  }
  drawText(ctx, input.cover.subtitle, mmBox(ctx, 14, 176, id === null ? 182 : 120, 16), {
    role: 'body',
    size: body(ctx, 12),
    fit: true,
    minSize: body(ctx, 9),
    color: colours.ink,
  })
}

/**
 * The school-notebook cover: a sheet in the accent colour, a header, a card on which the "Nom", "Matière" and "Année" lines are
 * filled in (the title, the evening's own words, the year), the date beneath.
 */
export const drawCahierCover = (ctx: DrawContext): void => {
  const { doc, input } = ctx
  const colours = input.colours
  const words = input.texts.typed
  flood(ctx, colours.accent)
  drawText(ctx, words.cahierHeader, mmBox(ctx, 36, 34, 138, 20), {
    role: 'title',
    size: 20,
    fit: true,
    minSize: 12,
    color: colours.accentInk,
    align: 'center',
  })
  const card = mmBox(ctx, 36, 64, 138, 92)
  doc.save().rect(card.x, card.y, card.w, card.h).fill(colours.paper).restore()
  doc.save().rect(card.x, card.y, card.w, card.h).lineWidth(0.5 * MM).strokeColor(colours.ink).stroke().restore()
  const year = yearOf(input.plan.chapters[0]?.startMs ?? 0, input.timeZone)
  const rows: readonly (readonly [string, string, number])[] = [
    [words.cahierName, input.cover.title, 17],
    [words.cahierSubject, words.cahierHeader, 15],
    [words.cahierYear, year, 15],
  ]
  rows.forEach(([label, value, size], index) => {
    const top = 72 + index * 26
    drawText(ctx, label, mmBox(ctx, 44, top + 5, 24, 8), {
      role: 'body',
      size: body(ctx, 11),
      fit: true,
      minSize: body(ctx, 8),
      color: colours.ink,
    })
    drawText(ctx, value, mmBox(ctx, 71, top, 95, 18), {
      role: 'title',
      size,
      fit: true,
      minSize: 11,
      color: colours.ink,
    })
    const line = mmBox(ctx, 44, top + 19.5, 122, 0)
    hairline(ctx, line.x, line.y, line.w, colours.ink)
  })
  drawText(ctx, input.cover.subtitle, mmBox(ctx, 36, 166, 138, 12), {
    role: 'body',
    size: body(ctx, 10),
    fit: true,
    minSize: body(ctx, 8),
    color: colours.accentInk,
    align: 'center',
  })
}

/** A chapter opening on a giant hour: "21 h" over the title, the time range and the number of photographs. */
export const drawHourOpener = (ctx: DrawContext, chapter: PlanChapter): void => {
  const { doc, input } = ctx
  const colours = input.colours
  const hour = chapterHourOf(chapter.startMs, input.timeZone)
  const box = mmBox(ctx, 12, 14, 196, 96)
  const face = faceFor(ctx, 'title', hour)
  // The size drawText will settle on: the largest of 230 pt whose line fits the box.
  let size = 230
  doc.font(face)
  const lineAt = (s: number): number => doc.fontSize(s).currentLineHeight(true)
  while (lineAt(size) > box.h && size > 60) size -= 0.5
  const digits = doc.fontSize(size).widthOfString(hour)
  const bigLine = lineAt(size)
  drawText(ctx, hour, box, { role: 'title', size, fit: true, minSize: 60, noBreak: true, color: colours.ink })
  const suffix = input.texts.typed.hourSuffix
  if (suffix.trim() !== '') {
    const small = size * 0.32
    const smallLine = lineAt(small)
    // On the baseline of the digits (the ascent is the larger part of the line).
    drawText(ctx, suffix, { x: box.x + digits + 4, y: box.y + 0.8 * (bigLine - smallLine), w: box.w - digits - 4, h: smallLine }, {
      role: 'title',
      size: small,
      noBreak: true,
      minSize: 8,
      color: colours.accentText,
    })
  }
  drawText(ctx, chapterTitleWith(chapter, input.language, input.host, input.programme), mmBox(ctx, 14, 118, 182, 22), {
    role: 'title',
    size: 40,
    fit: true,
    minSize: 14,
    color: colours.ink,
  })
  const rule = mmBox(ctx, 14, 146, 28, 1)
  hairline(ctx, rule.x, rule.y, rule.w, colours.accent, 0.9)
  drawText(ctx, chapterSubtitleWith(chapter, input.timeZone, input.language, input.host, input.programme), mmBox(ctx, 14, 152, 182, 16), {
    role: 'body',
    size: body(ctx, 11),
    fit: true,
    minSize: body(ctx, 9),
    color: colours.ink,
  })
}

/** A chapter opening with a tab of colour on the outer edge, its number in it: the title, the range and the count beside it. */
export const drawTabOpener = (ctx: DrawContext, chapter: PlanChapter): void => {
  const { doc, input, mode } = ctx
  const colours = input.colours
  // A chapter opens on a left-hand page: its outer edge is the left one, and the tab runs on into the bleed.
  const tab = mmBox(ctx, 0, 70, 14, 56)
  const reach = tab.x - (mode === 'print' ? origin(mode) : 0)
  doc.save().rect(reach, tab.y, tab.w + (tab.x - reach), tab.h).fill(colours.accent).restore()
  drawText(ctx, chapterNumeral(chapter.index), tab, {
    role: 'title',
    size: 24,
    noBreak: true,
    minSize: 12,
    color: colours.accentInk,
    align: 'center',
    valign: 'middle',
  })
  drawText(ctx, chapterTitleWith(chapter, input.language, input.host, input.programme), mmBox(ctx, 30, 72, 160, 34), {
    role: 'title',
    size: 40,
    fit: true,
    minSize: 14,
    color: colours.ink,
  })
  const rule = mmBox(ctx, 30, 110, 28, 1)
  hairline(ctx, rule.x, rule.y, rule.w, colours.accent, 0.9)
  drawText(ctx, chapterSubtitleWith(chapter, input.timeZone, input.language, input.host, input.programme), mmBox(ctx, 30, 116, 160, 12), {
    role: 'body',
    size: body(ctx, 11),
    fit: true,
    minSize: body(ctx, 9),
    color: colours.ink,
  })
}
