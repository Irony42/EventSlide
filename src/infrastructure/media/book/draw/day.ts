import { bookDayOf, type DayPage, type DayTile } from '../../../../domain/book/bookDay'
import { usedFocal } from '../../../../domain/book/bookFocal'
import type { PlanPage } from '../../../../domain/book/bookPlan'
import type { PhotoId } from '../../../../domain/shared/ids'
import { duotone, pixelsFor, prepareCover, type Prepared } from '../bookImages'
import { MM, TRIM_PT, drawText, fitText, inkAt, noteOrnament, origin, toRect, type DrawContext, type Rect } from './context'
import { imageFor, putImage, sharedImage } from './images'
import { inksOf } from './riso'

/**
 * Spec 53, P10: the two pages of the day (`bookDayOf` chooses everything: this only puts it where it says). A thumbnail is made
 * from the photograph's small rendition, at the size it prints, never from the original.
 */

const SCREEN = { dpi: 150, quality: 80 } as const
const PRINT = { dpi: 300, quality: 90 } as const

/** What the day's page shows of a `contents` or `stats` page, or `null`. */
export const dayPageOf = (ctx: DrawContext, page: Pick<PlanPage, 'template'>): DayPage | null => {
  if (page.template !== 'contents' && page.template !== 'stats') return null
  const { input } = ctx
  const day = bookDayOf({
    plan: input.plan,
    style: input.style,
    language: input.language,
    timeZone: input.timeZone,
    host: input.host,
    programme: input.programme,
    moments: input.moments ?? {},
    coverId: input.cover.photoId,
    lineSize: ({ text, role, width, size, floor }) => {
      const box = { w: (width / 100) * TRIM_PT, h: Number.MAX_SAFE_INTEGER }
      const line = { role, size, minSize: floor, noBreak: true, color: input.colours.ink }
      const held = fitText(ctx, text, box, line)
      return held.tooWide ? null : held.size
    },
  })
  return day === null ? null : day[page.template]
}

const tileImage = async (
  ctx: DrawContext,
  id: PhotoId,
  rect: Rect,
): Promise<{ readonly key: string; readonly image: Prepared }> => {
  const spec = ctx.mode === 'print' ? PRINT : SCREEN
  const width = pixelsFor(rect.w / MM, spec.dpi)
  const height = pixelsFor(rect.h / MM, spec.dpi)
  const key = `day|${ctx.mode}|${id}|${width}x${height}`
  // Shared by every page of the document, as the endpapers' tiles are.
  const kept = ctx.endpaper?.tiles ?? ctx.prepared
  let image = kept.get(key)
  if (image === undefined) {
    const focal = usedFocal(ctx.input.host?.focal[id], ctx.input.autoFocal?.[id], false)
    const print = ctx.mode === 'print'
    image = await prepareCover(await ctx.input.thumb(id), width, height, spec.quality, focal, print)
    if (ctx.input.style.mount === 'duotone') {
      image = await duotone(image, {
        blue: inksOf(ctx).blue,
        paper: ctx.input.colours.paper,
        pixelsPerMm: width / (rect.w / MM),
        disc: null,
        quality: spec.quality,
      })
    }
    kept.set(key, image)
  }
  return { key, image }
}

const drawTile = async (ctx: DrawContext, tile: DayTile): Promise<void> => {
  const rect = toRect(ctx, tile.box)
  const { key, image } = await tileImage(ctx, tile.photoId, rect)
  noteOrnament(ctx, 'dayTile', rect)
  ctx.doc.image(sharedImage(ctx.doc, key, image.jpeg) as never, rect.x, rect.y, {
    width: rect.w,
    height: rect.h,
  })
}

export const drawDayPage = async (ctx: DrawContext, page: DayPage): Promise<void> => {
  const { doc, input } = ctx
  if (page.photo !== null) {
    const side = TRIM_PT + 2 * origin(ctx)
    const whole: Rect = { x: 0, y: 0, w: side, h: side }
    // The photograph is on no slot of this page: its bytes are asked for directly.
    const own: DrawContext = { ...ctx, source: (id, from) => input.photo(id, from) }
    putImage(ctx, await imageFor(own, page.photo, whole, 'cover'), whole)
    return
  }
  const inkOf = (ink: 'ink' | 'accent'): string =>
    ink === 'accent' ? input.colours.accentText : input.colours.ink
  for (const rule of page.rules) {
    const at = toRect(ctx, { ...rule, h: 0 })
    const ink = inkAt(ctx, inkOf(rule.ink), 0.7)
    doc.save()
    if (ink.opacity < 1) doc.opacity(ink.opacity)
    doc.moveTo(at.x, at.y).lineTo(at.x + at.w, at.y).lineWidth(0.7).strokeColor(ink.color).stroke()
    doc.restore()
  }
  for (const tile of page.tiles) await drawTile(ctx, tile)
  for (const text of page.texts) {
    drawText(ctx, text.text, toRect(ctx, text.box), {
      role: text.role,
      size: text.size,
      fit: true,
      minSize: text.floor,
      color: inkOf(text.ink),
      align: text.align,
      valign: text.valign,
    })
  }
}
