import type { CoverBox } from '../../../../domain/book/bookCoverDesign'
import { openSync, type Font } from 'fontkit'
import { chapterSubtitleWith, chapterTitleWith } from '../../../../domain/book/bookHostTexts'
import type { PlanChapter } from '../../../../domain/book/bookPlan'
import {
  discOf,
  doubledTitleOffsetMm,
  doubledTitleSize,
  mixHex,
  multiplyHex,
  RISO_TOKENS,
  risoInks,
  type RisoInks,
} from '../../../../domain/book/bookRiso'
import type { PhotoId } from '../../../../domain/shared/ids'
import { duotone, pixelsFor, prepareContain, type Prepared } from '../bookImages'
import { RISO_WIDE_STRIP_MM } from '../../../../domain/book/bookCaptionLayout'
import { hostBoxMm } from '../../../../domain/book/bookTextBoxes'
import { multiplied } from './blend'
import { drawThankedNames } from './ending'
import {
  MM,
  TRIM_PT,
  TextOverflowError,
  drawText,
  faceFor,
  fitText,
  noteOrnament,
  origin,
  placeOf,
  thanksHeading,
  type DrawContext,
  type Rect,
  toRect,
} from './context'
import { imageBox, imageFor, keyOf, putImage, sharedImage } from './images'
import type { PhotoExtras } from './photos'

/**
 * Riso (spec 46, 7.5): two inks on uncoated paper, a fixed blue and the event's colour; where they overlap, a third tone.
 *
 * **Two renderings of one design.** The screen book overlaps the inks with a real `Multiply` blend (`blend.ts`). The printer
 * version has **no transparency at all**: every overlap is drawn as the colour it would make (`multiplyHex`), the
 * photographs are rasterised with their disc multiplied in, and a doubled title is drawn from its glyph outlines, the
 * overlap being the shadow clipped to the title. A colour at an opacity is mixed into the paper (`inkAt`).
 */

const sheetOf = (ctx: DrawContext): number => TRIM_PT + 2 * origin(ctx)

/** A box in millimetres of the cut page, as points on the sheet. */
export const mmBox = (ctx: DrawContext, x: number, y: number, w: number, h: number): Rect => ({
  x: origin(ctx) + x * MM,
  y: origin(ctx) + y * MM,
  w: w * MM,
  h: h * MM,
})

export const inksOf = (ctx: DrawContext): RisoInks => risoInks(ctx.input.colours.accent, ctx.input.colours.paper)

const isPrint = (ctx: DrawContext): boolean => ctx.mode === 'print'

// ------------------------------------------------------------------ discs --

export interface Disc {
  readonly cx: number
  readonly cy: number
  readonly r: number
}

const noteDisc = (ctx: DrawContext, disc: Disc): void =>
  noteOrnament(ctx, 'disc', { x: disc.cx - disc.r, y: disc.cy - disc.r, w: 2 * disc.r, h: 2 * disc.r })

/**
 * The disc of the second ink. On the screen it is multiplied into what lies under it (a dark theme) or laid on at 92 % (a
 * light theme, which would not show over the blue); in the printer version it is opaque: in the colour it makes on paper,
 * the photograph it overlaps having been rasterised with the overlap already in it.
 */
export const drawDisc = (ctx: DrawContext, disc: Disc): void => {
  const { doc } = ctx
  const inks = inksOf(ctx)
  const shape = (): PDFKit.PDFDocument => doc.circle(disc.cx, disc.cy, disc.r)
  if (isPrint(ctx)) {
    shape().fill(inks.light ? inks.accent : inks.accentOnPaper)
  } else if (inks.light) {
    doc.save()
    doc.opacity(RISO_TOKENS.lightDiscOpacity)
    shape().fill(inks.accent)
    doc.restore()
  } else {
    multiplied(doc, () => shape().fill(inks.accent))
  }
  noteDisc(ctx, disc)
}

/** A ring in the blue: the disc's outline, for a page that wants a second shape without a second ink. */
export const drawRing = (ctx: DrawContext, disc: Disc): void => {
  ctx.doc
    .save()
    .circle(disc.cx, disc.cy, disc.r - 0.35 * MM)
    .lineWidth(0.7 * MM)
    .strokeColor(RISO_TOKENS.blue)
    .stroke()
    .restore()
  noteDisc(ctx, disc)
}

// -------------------------------------------------------------- registration --

/** The registration cross: a circle and a cross in the blue, the second ink a hair off it (the misregistration is the point). */
export const drawRegMark = (ctx: DrawContext, x: number, y: number, size: number): void => {
  const { doc } = ctx
  const inks = inksOf(ctx)
  const unit = size / 12
  const mark = (dx: number, dy: number, color: string): void => {
    doc.save().lineWidth(0.9 * unit).strokeColor(color)
    doc.circle(x + dx + 6 * unit, y + dy + 6 * unit, 3.6 * unit).stroke()
    doc.moveTo(x + dx, y + dy + 6 * unit).lineTo(x + dx + size, y + dy + 6 * unit).stroke()
    doc.moveTo(x + dx + 6 * unit, y + dy).lineTo(x + dx + 6 * unit, y + dy + size).stroke()
    doc.restore()
  }
  if (isPrint(ctx)) {
    mark(0.8 * unit, 0.8 * unit, inks.accentOnPaper)
    mark(0, 0, inks.blue)
  } else {
    mark(0, 0, inks.blue)
    multiplied(doc, () => mark(0.8 * unit, 0.8 * unit, inks.accent))
  }
}

/**
 * The mark at the foot of a page, 6 mm. The page's number sits at its outer edge (spec 53, P6): the mark takes the other
 * side, so that the two never read as one; the hour of the page, which starts 21 mm in, keeps clear of it too.
 */
export const drawFootMark = (ctx: DrawContext): void => {
  const at = mmBox(ctx, ctx.footMarkSide === 'left' ? 10 : 194, 196, 6, 6)
  noteOrnament(ctx, 'regMark', at)
  drawRegMark(ctx, at.x, at.y, at.w)
}

// ------------------------------------------------------ doubled titles (type) --

const fonts = new Map<string, Font>()
export const fontAt = (path: string): Font => {
  let font = fonts.get(path)
  if (font === undefined) {
    font = openSync(path)
    fonts.set(path, font)
  }
  return font
}

const widthOf = (font: Font, text: string, size: number): number =>
  (font.layout(text).positions.reduce((sum, p) => sum + p.xAdvance, 0) * size) / font.unitsPerEm

/** Words are separated by plain spaces only: a non-breaking space, a hyphen and a name's own punctuation never break. */
export const wrapAtSpaces = (font: Font, text: string, size: number, width: number): string[] => {
  const words = text.split(/ +/).filter((word) => word !== '')
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const next = line === '' ? word : `${line} ${word}`
    if (line !== '' && widthOf(font, next, size) > width) {
      lines.push(line)
      line = word
    } else line = next
  }
  if (line !== '') lines.push(line)
  return lines
}

export const LEADING = 0.95
const EPSILON = 0.01
export const FLOOR = 12

export interface DoubledLayout {
  readonly lines: string[]
  readonly height: number
  readonly size: number
  /** Still too tall or too wide at the floor. */
  readonly over: boolean
}

/**
 * How a doubled title sets in a box: its own lines (at spaces only), shrunk in half points from its size down to 12 pt. The
 * drawing and the measurer of the proof (spec 47, 4.8) both ask it, so a title the proof calls fitting is the one drawn whole.
 */
export const layDoubledTitle = (
  font: Font,
  text: string,
  box: { readonly w: number; readonly h: number },
  big: number,
  small: number,
): DoubledLayout => {
  const lay = (at: number): DoubledLayout => {
    const lines = wrapAtSpaces(font, text, at, box.w)
    const height = lines.length * at * LEADING
    const wide = lines.some((line) => widthOf(font, line, at) > box.w + EPSILON)
    return { lines, height, size: at, over: height > box.h + EPSILON || wide }
  }
  // Too tall at the floor: the lines only grow with the size, so nothing between the start and the floor fits. Skip the descent
  // (it is slow on a very long text).
  const atFloor = lay(FLOOR)
  if (atFloor.over) return atFloor
  let size = doubledTitleSize(text, big, small)
  let laid = lay(size)
  while (laid.over && size > FLOOR) {
    size -= 0.5
    laid = lay(size)
  }
  return laid
}

export interface DoubledOptions {
  /** The size of a short title and of a very long one (`doubledTitleSize`). */
  readonly big: number
  readonly small: number
  /** Paper on an ink (a flat opener): the main impression is the paper, the shadow the blue. */
  readonly knock?: boolean
  /** What lies under the title: the paper (default) or the colour of a flat page. */
  readonly under?: string
}

/**
 * A title printed twice: the main impression, then the second ink offset by 1.2 mm (0.6 over 28 characters), multiplied.
 * It sets its own lines (at spaces only) and shrinks to fit the box, down to 12 pt; strict mode refuses what still does not
 * fit. Answers the height it took.
 */
export const drawDoubledTitle = (ctx: DrawContext, text: string, box: Rect, options: DoubledOptions): number => {
  if (text === '') return 0
  const { doc } = ctx
  const inks = inksOf(ctx)
  const path = faceFor(ctx, 'title', text)
  const font = fontAt(path)
  const laid = layDoubledTitle(font, text, box, options.big, options.small)
  const size = laid.size
  if (laid.over && ctx.strict === true) throw new TextOverflowError(text, laid.height, box.h, size)
  // Past the floor the title is drawn whole, a line over the box at most; it is never cut.
  const lines = laid.lines
  // A knocked-out title is the paper on an ink; the second impression is the blue. A normal one is the blue, then the theme colour.
  const under = options.under ?? ctx.input.colours.paper
  const knock = options.knock === true && !inks.light
  const main = knock ? ctx.input.colours.paper : inks.blue
  const shadow = knock ? inks.blue : inks.shadow
  const shadowOnly = multiplyHex(shadow, under)
  const overlap = multiplyHex(shadow, main)
  const offset = doubledTitleOffsetMm(text) * MM
  const ascent = (font.ascent / font.unitsPerEm) * size
  const scale = size / font.unitsPerEm
  const outlines = (dx: number): string =>
    lines
      .map((line, i) => {
        let pen = 0
        const run = font.layout(line)
        return run.glyphs
          .map((glyph, g) => {
            const position = run.positions[g]!
            const svg = glyph.path
              .transform(scale, 0, 0, -scale, box.x + dx + (pen + position.xOffset) * scale, box.y + dx + i * size * LEADING + ascent)
              .toSVG()
            pen += position.xAdvance
            return svg
          })
          .join(' ')
      })
      .join(' ')
  const drawLines = (dx: number, color: string): void => {
    for (const [i, line] of lines.entries()) {
      doc.fillColor(color).font(path).fontSize(size).text(line, box.x + dx, box.y + dx + i * size * LEADING, { lineBreak: false })
    }
  }
  if (isPrint(ctx)) {
    // No transparency: the shadow where it is alone, the main impression, then the shadow clipped to the main one.
    doc.save().path(outlines(offset)).fill(shadowOnly).restore()
    doc.save().path(outlines(0)).fill(main).restore()
    doc.save().path(outlines(0)).clip().path(outlines(offset)).fill(overlap).restore()
  } else {
    doc.save()
    drawLines(0, main)
    doc.restore()
    multiplied(doc, () => drawLines(offset, shadow))
  }
  const height = lines.length * size * LEADING
  const widest = Math.max(...lines.map((line) => widthOf(font, line, size)))
  ctx.trace?.push({ text, x: box.x, y: box.y, w: widest, h: height, size, boxH: box.h, fitted: size, overflowed: laid.over })
  return height
}

/**
 * A giant outlined figure (the number of a chapter, the rank of a photograph): the blue as a line, nothing inside, centred
 * vertically in its box. It is placed by hand and given no width: a text with a width goes through pdfkit's line wrapper,
 * which starts a new page for a line taller than what is left (the figure is 430 pt).
 */
export const drawOutline = (
  ctx: DrawContext,
  text: string,
  box: Rect,
  size: number,
  align: 'left' | 'center' | 'right',
): Rect => {
  const { doc } = ctx
  const path = faceFor(ctx, 'title', text)
  const font = fontAt(path)
  let at = size
  while (widthOf(font, text, at) > box.w && at > 40) at -= 5
  const width = widthOf(font, text, at)
  const x = align === 'left' ? box.x : align === 'center' ? box.x + (box.w - width) / 2 : box.x + box.w - width
  const top = box.y + (box.h - DIGIT_HEIGHT * at) / 2 - (font.ascent / font.unitsPerEm - DIGIT_HEIGHT) * at
  doc.save()
  doc.font(path).fontSize(at).lineWidth(0.5 * MM).strokeColor(RISO_TOKENS.blue)
  doc.text(text, x, top, { lineBreak: false, fill: false, stroke: true })
  doc.restore()
  // Where the figure really is: a text must not cross it (the bench reads it as an ornament).
  const drawn: Rect = { x, y: box.y + (box.h - DIGIT_HEIGHT * at) / 2, w: width, h: DIGIT_HEIGHT * at }
  noteOrnament(ctx, 'numeral', drawn)
  return drawn
}

/** How much of its height the rank behind a photograph may be hidden by that photograph. */
export const NUMERAL_HIDDEN = 0.15

/**
 * The rank behind a lone photograph: it starts a little under the photograph's lower edge (no more than `NUMERAL_HIDDEN` of
 * its height is behind it, so it reads) and is brought down in size to end above `limit`. `null` when no figure of a readable
 * size fits there.
 */
export const numeralBelow = (
  photoBottom: number,
  limit: number,
  full = 250,
): { readonly size: number; readonly top: number; readonly height: number } | null => {
  const size = Math.min(full, (limit - photoBottom) / ((1 - NUMERAL_HIDDEN) * DIGIT_HEIGHT))
  if (size < 70) return null
  const height = DIGIT_HEIGHT * size
  return { size, top: photoBottom - NUMERAL_HIDDEN * height, height }
}

/** The height of a figure, in em (the digits of the faces are about as tall as a capital). */
const DIGIT_HEIGHT = 0.7

// --------------------------------------------------------------- photographs --

/**
 * A photograph in one ink in a box, with the disc beside it if there is one. Answers the rectangle the picture took.
 * In the printer version a disc on a dark theme is drawn first and the photograph, which carries the overlap, over it.
 */
export const putDuotone = async (
  ctx: DrawContext,
  id: PhotoId,
  rect: Rect,
  fit: 'cover' | 'contain',
  disc: Disc | null,
  slotAspect: number | null = null,
): Promise<Rect> => {
  const { doc } = ctx
  const inks = inksOf(ctx)
  const image = await imageFor(ctx, id, rect, fit, slotAspect)
  const shown = imageBox(image, rect)
  const baked = isPrint(ctx) && disc !== null && !inks.light
  const scale = image.width / shown.w
  const at = (value: number, from: number): number => Math.round((value - from) * scale)
  const key = [
    'duo',
    ctx.mode,
    keyOf(id, rect, fit),
    baked && disc !== null ? `${at(disc.cx, shown.x)},${at(disc.cy, shown.y)},${Math.round(disc.r * scale)}` : '-',
  ].join('|')
  let tone = ctx.prepared.get(key)
  if (tone === undefined) {
    tone = await duotone(image, {
      blue: inks.blue,
      paper: ctx.input.colours.paper,
      pixelsPerMm: scale * MM,
      disc:
        baked && disc !== null
          ? { cx: (disc.cx - shown.x) * scale, cy: (disc.cy - shown.y) * scale, r: disc.r * scale, color: inks.accent }
          : null,
      quality: isPrint(ctx) ? 90 : 82,
    })
    ctx.prepared.set(key, tone)
  }
  if (baked && disc !== null) drawDisc(ctx, disc)
  doc.image(tone.jpeg, shown.x, shown.y, { width: shown.w, height: shown.h })
  if (!baked && disc !== null) drawDisc(ctx, disc)
  return shown
}

const labelOf = (extras: PhotoExtras): string =>
  [extras.author, extras.time ?? null].filter((part): part is string => part !== null && part !== '').join(', ')

/**
 * One photograph of a page in Riso: in one ink, its disc past the bottom right corner, the first name and the hour under it.
 * A full page runs to the cut with a strip of paper under it for the label; a hero photograph carries its caption in the
 * title face. The big outlined rank sits behind a lone photograph.
 */
export const drawDuotonePhoto = async (
  ctx: DrawContext,
  id: PhotoId,
  rect: Rect,
  template: string,
  hero: boolean,
  contain: boolean,
  extras: PhotoExtras,
): Promise<void> => {
  const { input } = ctx
  const ink = input.colours.ink
  const label = labelOf(extras)
  if (template === 'full') {
    const sheet = sheetOf(ctx)
    const strip = RISO_WIDE_STRIP_MM * MM
    await putDuotone(ctx, id, { x: 0, y: 0, w: sheet, h: sheet - origin(ctx) - strip }, 'cover', null)
    const at: Rect = { x: origin(ctx) + 14 * MM, y: sheet - origin(ctx) - strip + 3.5 * MM, w: 150 * MM, h: 8 * MM }
    drawText(ctx, label, at, { role: 'authors', size: 11, minSize: 7, noBreak: true, color: ink })
    drawFootMark(ctx)
    return
  }
  const size = hero ? 11 : 7.5
  const band = size * 1.25 + 5
  const place = placeOf(ctx, rect, hero, extras.caption !== null)
  let caption = place.room
  const areaAbove = (room: number): Rect => ({ x: rect.x, y: rect.y, w: rect.w, h: Math.max(rect.h - band - room, 6 * MM) })
  let area = areaAbove(caption)
  // A lone photograph has the page to itself: the outlined rank behind it, a disc past its corner. Two or more share it with each other's labels.
  const big = hero && template === 'single'
  const rank = input.numbers.photoNumbers[id]
  const imageIn = async (at: Rect): Promise<Rect> =>
    imageBox(await imageFor(ctx, id, at, contain ? 'contain' : 'cover', rect.w / rect.h), at)
  let placed = await imageIn(area)
  const captionStyle = { role: 'title', size: 18, fit: true, minSize: 9, color: ink } as const
  if (place.box !== null && extras.caption !== null) {
    // A caption still too long at its floor runs past its box: the photograph gives the room it really takes.
    const width = big ? placed.w - 1.2 * discOf(placed).r : placed.w
    const takes = fitText(ctx, extras.caption, { w: width, h: place.box.h }, captionStyle).height
    if (takes > caption) {
      caption = takes
      area = areaAbove(caption)
      placed = await imageIn(area)
    }
  }
  let figure: Rect | null = null
  if (big && rank !== undefined) {
    const at = numeralBelow(placed.y + placed.h, origin(ctx) + 180 * MM)
    if (at !== null) figure = drawOutline(ctx, String(rank), { ...mmBox(ctx, 60, 0, 140, 0), y: at.top, h: at.height }, at.size, 'right')
  }
  const disc = big ? discOf(placed) : null
  await putDuotone(ctx, id, area, contain ? 'contain' : 'cover', disc, rect.w / rect.h)
  const wide = disc === null ? placed.w : placed.w - 0.6 * (2 * disc.r)
  // A label stays off the figure under the photograph.
  const room = figure === null ? wide : Math.max(20 * MM, Math.min(wide, figure.x - placed.x - 3 * MM))
  let y = placed.y + placed.h + 4
  if (place.box !== null && extras.caption !== null) {
    // The name stands under the caption as it was set, however narrow the figure left it.
    y += Math.max(caption, drawText(ctx, extras.caption, { x: placed.x, y, w: room, h: place.box.h }, captionStyle))
  }
  drawText(ctx, label, { x: placed.x, y, w: room, h: size * 1.25 + 1 }, {
    role: 'authors',
    size,
    minSize: 6,
    noBreak: true,
    color: ink,
  })
  if (big) drawFootMark(ctx)
}

/** One half of a photograph spread over two pages, in one ink, with a strip of paper under it for the caption. */
export const drawDuotoneWideHalf = async (
  ctx: DrawContext,
  id: PhotoId,
  half: 'left' | 'right',
  extras: PhotoExtras,
): Promise<void> => {
  const { doc, input } = ctx
  const sheet = sheetOf(ctx)
  const strip = 14 * MM
  const whole: Rect = { x: 0, y: 0, w: 2 * TRIM_PT + 2 * origin(ctx), h: sheet - origin(ctx) - strip }
  const inks = inksOf(ctx)
  const image: Prepared = await imageFor(ctx, id, whole, 'cover')
  const key = ['duo', ctx.mode, 'wide', keyOf(id, whole, 'cover')].join('|')
  let tone = ctx.prepared.get(key)
  if (tone === undefined) {
    tone = await duotone(image, {
      blue: inks.blue,
      paper: input.colours.paper,
      pixelsPerMm: (image.width / whole.w) * MM,
      disc: null,
      quality: isPrint(ctx) ? 90 : 82,
    })
    ctx.prepared.set(key, tone)
  }
  doc.save()
  doc.rect(0, 0, sheet, sheet).clip()
  doc.image(sharedImage(doc, 'duowide:' + key, tone.jpeg) as never, half === 'left' ? whole.x : whole.x - TRIM_PT, 0, {
    width: whole.w,
    height: whole.h,
  })
  doc.restore()
  const place = placeOf(ctx, { x: 0, y: 0, w: 2 * TRIM_PT, h: TRIM_PT }, true, extras.caption !== null, 'wide')
  if (half === 'right' && extras.caption !== null && place.box !== null) {
    const at = place.box
    drawText(ctx, extras.caption, { x: origin(ctx) + at.x - TRIM_PT, y: origin(ctx) + at.y, w: at.w, h: at.h }, { role: 'body', size: 10, minSize: 7, noBreak: true, color: input.colours.ink })
  }
}

// ------------------------------------------------------------------- covers --

/**
 * Riso's front cover: the cover photograph in one ink across the top with its disc, the title printed twice, the date and
 * the place in the blue and a registration cross. Without a photograph: two discs.
 */
export const drawDuotoneCover = async (ctx: DrawContext, id: PhotoId | null): Promise<void> => {
  const { input } = ctx
  const sheet = sheetOf(ctx)
  if (id !== null) {
    const photo: Rect = { x: 0, y: 0, w: sheet, h: origin(ctx) + 118 * MM }
    const at = mmBox(ctx, 146, -14, 76, 76)
    await putDuotone(ctx, id, photo, 'cover', { cx: at.x + at.w / 2, cy: at.y + at.h / 2, r: at.w / 2 })
  } else {
    const big = mmBox(ctx, 52, 8, 106, 106)
    drawDisc(ctx, { cx: big.x + big.w / 2, cy: big.y + big.h / 2, r: big.w / 2 })
    const small = mmBox(ctx, 150, 70, 36, 36)
    drawRing(ctx, { cx: small.x + small.w / 2, cy: small.y + small.h / 2, r: small.w / 2 })
  }
  drawDoubledTitle(ctx, input.cover.title, mmBox(ctx, 14, 124, 182, 56), { big: 52, small: 28 })
  drawText(ctx, input.cover.subtitle, mmBox(ctx, 14, 183, 140, 14), {
    role: 'authors',
    size: 11,
    fit: true,
    minSize: 8,
    color: input.colours.ink,
  })
  const mark = mmBox(ctx, 184, 184, 6, 6)
  drawRegMark(ctx, mark.x, mark.y, mark.w)
}

/**
 * The back cover, in one colour: the blue to the edges, the title knocked out of it. On a dark theme the control strip
 * shows the two inks and their overlap, in full and in tints; a light theme is one ink only, so there is nothing to compare.
 */
export const drawDuotoneBack = async (ctx: DrawContext, dateAt: CoverBox | null = null): Promise<void> => {
  const { doc, input } = ctx
  const inks = inksOf(ctx)
  const sheet = sheetOf(ctx)
  const paper = input.colours.paper
  doc.rect(0, 0, sheet, sheet).fill(inks.blue)
  drawText(ctx, input.cover.title, mmBox(ctx, 14, 14, 182, 66), {
    role: 'title',
    size: 34,
    fit: true,
    minSize: 14,
    color: paper,
  })
  // Spec 53, P11: with a photograph on the back, the date keeps to the left of it.
  const date = dateAt === null ? mmBox(ctx, 14, 84, 182, 20) : toRect(ctx, dateAt)
  drawText(ctx, input.cover.subtitle, date, { role: 'body', size: 11, fit: true, minSize: 8, color: paper })
  const back = input.host?.back ?? null
  if (back !== null) {
    const room = hostBoxMm('riso', 'back')
    drawText(ctx, back, mmBox(ctx, room.x, room.y, room.w, room.h), {
      role: 'body',
      size: 9,
      fit: true,
      minSize: Math.max(7, input.style.minBodySize),
      color: paper,
    })
  }
  if (!inks.light) {
    const strip = mmBox(ctx, 14, 150, 182, 40)
    const column = (strip.w - 2 * 4 * MM) / 3
    for (const [i, color] of [inks.blue, inks.accent, inks.overlap].entries()) {
      const x = strip.x + i * (column + 4 * MM)
      doc.save().rect(x, strip.y, column, 14 * MM).lineWidth(0.3 * MM).fillAndStroke(color, paper).restore()
      noteOrnament(ctx, 'bar', { x, y: strip.y, w: column, h: 14 * MM })
      for (const [t, tint] of [0.75, 0.5, 0.25].entries()) {
        doc.rect(x, strip.y + 14 * MM + 1.5 * MM + t * 6.5 * MM, column, 5 * MM).fill(mixHex(inks.blue, color, tint))
      }
    }
    noteOrnament(ctx, 'strip', strip)
    drawText(ctx, input.texts.riso.proof, mmBox(ctx, 14, 196, 182, 6), { role: 'body', size: 9, fit: true, minSize: 6, color: paper })
  }
  if (input.logo !== null) {
    const slot = mmBox(ctx, 90, 112, 30, 24)
    doc.rect(slot.x - 2 * MM, slot.y - 2 * MM, slot.w + 4 * MM, slot.h + 4 * MM).fill(paper)
    putImage(ctx, await prepareContain(input.logo, pixelsFor(slot.w / MM, 150), pixelsFor(slot.h / MM, 150), 85), slot)
  }
}

// ---------------------------------------------------------------------- pages --

/** The page of a title: the title printed twice, the date and the place under it, a disc. */
export const drawDuotoneTitlePage = async (ctx: DrawContext): Promise<void> => {
  const { input } = ctx
  const disc = mmBox(ctx, 150, 20, 40, 40)
  drawDisc(ctx, { cx: disc.x + disc.w / 2, cy: disc.y + disc.h / 2, r: disc.w / 2 })
  if (input.logo !== null) {
    const slot = mmBox(ctx, 14, 14, 40, 30)
    putImage(ctx, await prepareContain(input.logo, pixelsFor(slot.w / MM, 150), pixelsFor(slot.h / MM, 150), 85), slot)
  }
  drawDoubledTitle(ctx, input.cover.title, mmBox(ctx, 14, 66, 182, 70), { big: 48, small: 28 })
  drawText(ctx, input.cover.subtitle, mmBox(ctx, 14, 144, 182, 24), {
    role: 'authors',
    size: 12,
    fit: true,
    minSize: 8,
    color: input.colours.ink,
  })
  drawFootMark(ctx)
}

/**
 * The opening of a chapter: the event's colour flat on the whole sheet, the chapter's number as a giant outline, its name printed
 * twice, knocked out of the colour (a light theme prints it in the blue instead), then how many photographs and when.
 */
export const drawFlatOpener = (ctx: DrawContext, chapter: PlanChapter): void => {
  const { doc, input } = ctx
  const inks = inksOf(ctx)
  const sheet = sheetOf(ctx)
  doc.rect(0, 0, sheet, sheet).fill(inks.accent)
  noteOrnament(ctx, 'flat', { x: 0, y: 0, w: sheet, h: sheet })
  // The figure stays above the title: its box ends at 124 mm, the title's starts at 134.
  drawOutline(ctx, String(chapter.index + 1), mmBox(ctx, -6, 2, 230, 122), 430, 'center')
  drawDoubledTitle(ctx, chapterTitleWith(chapter, input.language, input.host, input.programme), mmBox(ctx, 14, 134, 182, 44), {
    big: 56,
    small: 38,
    knock: true,
    under: inks.accent,
  })
  drawText(ctx, chapterSubtitleWith(chapter, input.timeZone, input.language, input.host, input.programme), mmBox(ctx, 14, 184, 182, 10), {
    role: 'body',
    size: 11,
    fit: true,
    minSize: 8,
    color: input.colours.accentInk,
  })
}

/** The thanks: a giant "Thank you" printed twice, then the photographers. */
export const drawDuotoneThanks = (ctx: DrawContext): void => {
  const { input } = ctx
  drawDoubledTitle(ctx, input.texts.riso.thanks, mmBox(ctx, 14, 18, 182, 60), { big: 78, small: 40 })
  drawText(ctx, thanksHeading(ctx), mmBox(ctx, 14, 96, 182, 14), {
    role: 'title',
    size: 20,
    fit: true,
    minSize: 12,
    color: input.colours.ink,
  })
  drawThankedNames(ctx)
  drawFootMark(ctx)
}

/** The last page: the goodbye printed twice, the notes about what the book leaves out, the mention. */
export const drawDuotoneEnd = (ctx: DrawContext): void => {
  const { input } = ctx
  drawDoubledTitle(ctx, input.texts.riso.bye, mmBox(ctx, 14, 52, 182, 44), { big: 40, small: 24 })
  const notes = [input.closing.videosNote, input.closing.voicesNote, input.closing.extraMessagesNote]
    .filter((note): note is string => note !== null)
    .join('\n')
  // The host's line takes the room under the goodbye; the notes move down to leave it (without one, nothing moves).
  const endNote = input.host?.endNote ?? null
  if (endNote !== null) {
    const room = hostBoxMm('riso', 'endNote')
    drawText(ctx, endNote, mmBox(ctx, room.x, room.y, room.w, room.h), {
      role: 'body',
      size: 11,
      fit: true,
      minSize: Math.max(7, input.style.minBodySize),
      color: input.colours.ink,
      lineGap: 3,
    })
  }
  drawText(ctx, notes, endNote === null ? mmBox(ctx, 14, 110, 182, 60) : mmBox(ctx, 14, 130, 182, 44), {
    role: 'body',
    size: 11,
    fit: true,
    minSize: 8,
    color: input.colours.ink,
    lineGap: 3,
  })
  drawText(ctx, input.texts.createdWith, mmBox(ctx, 14, 184, 160, 8), {
    role: 'authors',
    size: 9,
    color: input.colours.ink,
    opacity: 0.6,
  })
  drawFootMark(ctx)
}
