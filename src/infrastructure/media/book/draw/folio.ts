import { FOLIO_FLOOR, folioOf, type FolioEntry } from '../../../../domain/book/bookFolio'
import type { PlanPage } from '../../../../domain/book/bookPlan'
import { drawText, faceFor, toRect, type DrawContext } from './context'

/**
 * Spec 53, P6: the number of the page and the name of its part of the book, at the outer edge (`bookFolio.ts` decides
 * where and whether). Vector text: no cost at the printer.
 */
export const drawFolio = (ctx: DrawContext, page: PlanPage, entry: FolioEntry): void => {
  const folio = folioOf(
    page,
    entry,
    ctx.input.style,
    ctx.input.colours,
    ctx.input.hourFooter === true,
  )
  if (folio === null) return
  const box = toRect(ctx, folio.box)
  const gap = toRect(ctx, { x: 0, y: 0, w: folio.gap, h: 0 }).w
  const { doc } = ctx
  const widthOf = (role: 'authors' | 'body', text: string, size: number): number =>
    doc.font(faceFor(ctx, role, text)).fontSize(size).widthOfString(text)
  const right = folio.side === 'right'

  const numberW = widthOf('authors', folio.number, folio.size) + 0.5
  const numberX = right ? box.x + box.w - numberW : box.x
  drawText(
    ctx,
    folio.number,
    { x: numberX, y: box.y, w: numberW, h: box.h },
    { role: 'authors', size: folio.size, color: folio.numberColor, noBreak: true, valign: 'middle' },
  )
  if (folio.title === null) return

  const room = box.w - numberW - gap
  let size = folio.size
  while (widthOf('body', folio.title, size) > room && size > FOLIO_FLOOR) size -= 0.5
  const titleW = Math.min(room, widthOf('body', folio.title, size) + 0.5)
  drawText(
    ctx,
    folio.title,
    { x: right ? numberX - gap - titleW : numberX + numberW + gap, y: box.y, w: titleW, h: box.h },
    { role: 'body', size, minSize: size, color: folio.titleColor, noBreak: true, valign: 'middle' },
  )
}
