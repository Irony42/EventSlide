import { BOOK_TEMPLATES, type TemplateId } from '../../../../domain/book/bookTemplates'
import type { PlanPage } from '../../../../domain/book/bookPlan'
import { firstSlotOf, hourFootOf } from '../../../../domain/book/bookCurveLayout'
import { drawText, toRect, type DrawContext, type Rect } from './context'

export const rule = (ctx: DrawContext, centreX: number, y: number, width: number): void => {
  ctx.doc
    .save()
    .moveTo(centreX - width / 2, y)
    .lineTo(centreX + width / 2, y)
    .lineWidth(0.8)
    .strokeColor(ctx.input.colours.accent)
    .stroke()
    .restore()
}

export const textBox = (ctx: DrawContext, template: TemplateId, index: number): Rect =>
  toRect(ctx.mode, BOOK_TEMPLATES[template].texts[index]!)

export const sheetBox = (ctx: DrawContext, x: number, y: number, w: number, h: number): Rect =>
  toRect(ctx.mode, { x, y, w, h })

/** Spec 49, PR 5: the hour of the page's first photograph, small, at the foot, when the host asked for it. Vector text: no cost at the printer. */
export const drawHourFoot = (ctx: DrawContext, page: PlanPage): void => {
  if (ctx.input.hourFooter !== true) return
  const first = firstSlotOf(page.slots, ctx.input.numbers.photoNumbers)
  const foot = hourFootOf(page, ctx.input.style, ctx.input.colours, ctx.texts.times[first])
  if (foot === null) return
  drawText(ctx, foot.text, toRect(ctx.mode, foot.box), {
    role: 'body',
    size: foot.size,
    fit: true,
    minSize: foot.size,
    color: foot.color,
    align: foot.align,
    noBreak: true,
    kicker: foot.kicker,
  })
}
