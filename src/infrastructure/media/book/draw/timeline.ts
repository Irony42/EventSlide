import { curveViewOf } from '../../../../domain/book/bookCurve'
import { curveLayout, curvePalette, type CurveShape } from '../../../../domain/book/bookCurveLayout'
import { drawText, toRect, TRIM_PT, type DrawContext } from './context'

/**
 * The page of the evening's curve (spec 49, PR 5). Every bar, rule and word comes from `curveLayout`, the one function the
 * web preview reads too, in percent of the cut page: this file only turns them into pdfkit calls, in the style's colours.
 */
export const drawTimeline = (ctx: DrawContext): void => {
  const { input, doc, mode } = ctx
  const view = curveViewOf(input.plan, input.timeZone, input.language)
  if (view === null) return
  const palette = curvePalette(input.style, input.colours)
  const at = (x: number, y: number): { x: number; y: number } => {
    const { x: px, y: py } = toRect(mode, { x, y, w: 0, h: 0 })
    return { x: px, y: py }
  }
  const draw = (shape: CurveShape): void => {
    switch (shape.k) {
      case 'text':
        drawText(ctx, shape.text, toRect(mode, shape), {
          role: shape.role,
          size: shape.size,
          fit: true,
          minSize: shape.min,
          color: palette[shape.color],
          align: shape.align,
          ...(shape.kicker === true ? { kicker: true } : {}),
          ...(shape.noBreak === true ? { noBreak: true } : {}),
        })
        return
      case 'rect': {
        const box = toRect(mode, shape)
        doc.save()
        if (shape.rot !== undefined && shape.rot !== 0) {
          doc.rotate(shape.rot, { origin: [box.x + box.w / 2, box.y + box.h / 2] })
        }
        const radius = ((shape.r ?? 0) / 100) * TRIM_PT
        if (radius > 0) doc.roundedRect(box.x, box.y, box.w, box.h, radius)
        else doc.rect(box.x, box.y, box.w, box.h)
        if (shape.fill !== null && shape.stroke !== undefined) {
          doc.lineWidth(shape.sw ?? 0.5).fillAndStroke(palette[shape.fill], palette[shape.stroke])
        } else if (shape.fill !== null) {
          doc.fill(palette[shape.fill])
        } else if (shape.stroke !== undefined) {
          doc.lineWidth(shape.sw ?? 0.5).stroke(palette[shape.stroke])
        }
        doc.restore()
        return
      }
      case 'line': {
        const a = at(shape.x1, shape.y1)
        const b = at(shape.x2, shape.y2)
        doc.save().moveTo(a.x, a.y).lineTo(b.x, b.y).lineWidth(shape.sw).stroke(palette[shape.stroke]).restore()
        return
      }
      case 'poly': {
        doc.save()
        shape.points.forEach(([x, y], i) => {
          const p = at(x, y)
          if (i === 0) doc.moveTo(p.x, p.y)
          else doc.lineTo(p.x, p.y)
        })
        if (shape.fill !== null) {
          if (shape.opacity !== undefined) doc.fillOpacity(shape.opacity)
          doc.fill(palette[shape.fill])
        } else if (shape.stroke !== null) {
          doc.lineWidth(shape.sw).lineJoin('round').stroke(palette[shape.stroke])
        }
        doc.restore()
        return
      }
      case 'ellipse': {
        const c = at(shape.cx, shape.cy)
        doc.save()
        if (shape.rot !== undefined) doc.rotate(shape.rot, { origin: [c.x, c.y] })
        doc
          .ellipse(c.x, c.y, (shape.rx / 100) * TRIM_PT, (shape.ry / 100) * TRIM_PT)
          .lineWidth(shape.sw)
          .stroke(palette[shape.stroke])
        doc.restore()
      }
    }
  }
  for (const shape of curveLayout(view, input.style)) draw(shape)
}
