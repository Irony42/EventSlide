import { BOOK_TEMPLATES, type TemplateId } from '../../../../domain/book/bookTemplates'
import { toRect, type DrawContext, type Rect } from './context'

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
