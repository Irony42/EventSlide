import { closingPageOf, type ClosingPage } from '../../../../domain/book/bookClosing'
import { hostBoxMm, type BoxMm } from '../../../../domain/book/bookTextBoxes'
import { layoutThanks, thankedItems, thanksSpecOf } from '../../../../domain/book/bookThanks'
import type { ClosingPhoto } from '../../../../application/ports/bookRenderer'
import { MM, TRIM_PT, drawText, faceFor, origin, toRect, type DrawContext, type Rect } from './context'
import { imageFor, putImage } from './images'
import { putDuotone } from './riso'

/** The two last pages (spec 53, P8): the names of the thanks page, and the photograph that closes the book. */

const PAGE_MM = 210

const sheetRect = (ctx: Pick<DrawContext, 'mode' | 'bleedPt'>, box: BoxMm): Rect =>
  toRect(ctx, {
    x: (box.x / PAGE_MM) * 100,
    y: (box.y / PAGE_MM) * 100,
    w: (box.w / PAGE_MM) * 100,
    h: (box.h / PAGE_MM) * 100,
  })

/** The names, on the lines the domain lays out: each one set whole. */
export const drawThankedNames = (ctx: DrawContext): void => {
  const { doc, input, texts } = ctx
  const spec = thanksSpecOf(input.style)
  const items = thankedItems(
    texts.photographers.map((p) => p.name),
    input.plan.photographers.length,
    input.language,
  )
  const widthAt = (text: string, size: number): number => {
    doc.font(faceFor(ctx, 'body', text)).fontSize(size)
    return doc.widthOfString(text)
  }
  const layout = layoutThanks(items, input.language, spec, widthAt)
  for (const line of layout.lines) {
    const box = sheetRect(ctx, line)
    // A line that may not break takes no alignment from pdfkit: a centred one is placed here.
    const spare = spec.align === 'center' ? Math.max(0, box.w - widthAt(line.text, layout.size)) : 0
    drawText(ctx, line.text, { ...box, x: box.x + spare / 2, w: box.w - spare / 2 }, {
      role: 'body',
      size: layout.size,
      minSize: layout.size,
      noBreak: true,
      color: input.colours.ink,
    })
  }
}

/** The box of the photograph on the sheet: a side that reaches the cut runs on into the bleed. */
export const photoRect = (
  ctx: Pick<DrawContext, 'mode' | 'bleedPt'>,
  box: BoxMm,
): Rect => {
  const rect = sheetRect(ctx, box)
  const bleed = origin(ctx)
  const left = box.x <= 0 ? bleed : 0
  const top = box.y <= 0 ? bleed : 0
  const right = box.x + box.w >= PAGE_MM ? bleed : 0
  const bottom = box.y + box.h >= PAGE_MM ? bleed : 0
  return { x: rect.x - left, y: rect.y - top, w: rect.w + left + right, h: rect.h + top + bottom }
}

const closingPage = (ctx: DrawContext, photo: ClosingPhoto): ClosingPage => {
  const { input } = ctx
  const room = hostBoxMm(input.style.id, 'endNote')
  return closingPageOf(input.style, photo, {
    goodbye: input.style.ours
      ? input.texts.gazette.signoff
      : input.style.mount === 'duotone'
        ? input.texts.riso.bye
        : null,
    endNote: input.host?.endNote ?? null,
    endNoteRoom: room,
    notes: [input.closing.videosNote, input.closing.voicesNote, input.closing.extraMessagesNote]
      .filter((note): note is string => note !== null)
      .join('\n'),
    credit: input.texts.ending.lastPhoto(photo.author, photo.time),
    mention: input.texts.createdWith,
  })
}

/** The last page: the last photograph of the evening, its line and the mention at the foot. */
export const drawClosingPage = async (ctx: DrawContext, photo: ClosingPhoto): Promise<void> => {
  const { doc, input } = ctx
  const page = closingPage(ctx, photo)
  const rect = photoRect(ctx, page.photo)
  const fit = page.contain ? 'contain' : 'cover'
  if (input.style.mount === 'duotone') {
    await putDuotone(ctx, photo.id, rect, fit, null)
  } else {
    putImage(ctx, await imageFor(ctx, photo.id, rect, fit), rect)
  }
  if (page.foot.kind === 'shade') {
    const top = origin(ctx) + page.foot.top * MM
    const sheet = TRIM_PT + 2 * origin(ctx)
    const shade = doc.linearGradient(0, top, 0, sheet)
    // Dark enough under the highest line, whatever the photograph.
    shade.stop(0, '#000000', 0).stop(0.45, '#000000', 0.55).stop(1, '#000000', 0.78)
    doc.save().rect(0, top, sheet, sheet - top).fill(shade).restore()
  }
  const color = page.foot.kind === 'shade' ? '#ffffff' : input.colours.ink
  for (const row of page.rows) {
    drawText(ctx, row.text, sheetRect(ctx, row), {
      role: row.role,
      size: row.size,
      fit: true,
      minSize: row.floor,
      color,
      align: row.align,
      valign: 'middle',
    })
  }
}
