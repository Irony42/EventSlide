import type { PhotoId } from '../../../../domain/shared/ids'
import { pixelsFor, prepareContain, prepareCover, reduce, type Prepared } from '../bookImages'
import { usedFocal } from '../../../../domain/book/bookFocal'
import { printSourceFor } from '../../../../domain/book/bookPrint'
import { type Finish, liftFor, NO_FINISH } from '../../../../domain/book/bookRetouch'
import { MM, type DrawContext, type Rect } from './context'

/** Resolution and quality of each file (spec 26, 4.8). */
const SCREEN = { dpi: 150, quality: 82 } as const
const PRINT = { dpi: 300, quality: 92 } as const

/**
 * What is done to a photograph once cut (spec 48, 4.3). Nothing when the host turned the retouch off, and nothing in Riso,
 * which retones every photograph itself. The sharpening is the printer's: a screen book alone is lifted, never sharpened (when a printer version is made too, the screen copy is a reduction of the sharpened printer image and inherits it, spec 48, 4.3).
 */
const finishOf = async (ctx: DrawContext, id: PhotoId, print: boolean): Promise<Finish> => {
  const on = ctx.input.retouch && ctx.input.style.id !== 'riso'
  if (!on) return NO_FINISH
  return { gamma: ctx.luma === undefined ? 1 : liftFor(await ctx.luma(id)), sharpen: print }
}

export const keyOf = (id: PhotoId, rect: Rect, fit: 'cover' | 'contain'): string =>
  `${id}|${Math.round(rect.w)}x${Math.round(rect.h)}|${fit}`

/**
 * A photograph at the size of its box: decoded and cropped once at the printer's resolution when the
 * printer version is made, the screen copy being a reduction of it; at screen resolution otherwise.
 */
export const imageFor = async (
  ctx: DrawContext,
  id: PhotoId,
  rect: Rect,
  fit: 'cover' | 'contain',
  /** The aspect (width over height) of the whole slot, which the crop dialog frames; a contained print needs it to apply a crop. */
  slotAspect: number | null = null,
): Promise<Prepared> => {
  // The crop (spec 47, 4.10; spec 53, P2) is part of what was prepared: two crops of one photograph are two images.
  // A contained print is never recropped by the automatic point; the host's crop applies to it (what they framed is the
  // print), and without the slot's shape there is no frame to apply.
  const aimed = ctx.input.host?.focal[id] ?? null
  const focal =
    fit === 'cover'
      ? usedFocal(aimed, ctx.input.autoFocal?.[id], false)
      : slotAspect !== null
        ? aimed
        : null
  const key =
    keyOf(id, rect, fit) +
    (focal === null
      ? ''
      : `|${focal.x},${focal.y},${focal.zoom ?? 1}` + (fit === 'cover' ? '' : `|${slotAspect}`))
  const wMm = rect.w / MM
  const hMm = rect.h / MM
  // One photograph's bytes at a time, read when needed (the printer's are the originals): see `DrawContext.source`.
  const make = async (w: number, h: number, quality: number, print: boolean): Promise<Prepared> => {
    // The printer's box is drawn from the original when it is big, from `display` otherwise; a screen book alone, always `display`.
    const bytes = await ctx.source(id, print ? printSourceFor({ w: wMm, h: hMm }) : 'display')
    return fit === 'cover'
      ? prepareCover(bytes, w, h, quality, focal, print, await finishOf(ctx, id, print))
      : prepareContain(
          bytes,
          w,
          h,
          quality,
          print,
          await finishOf(ctx, id, print),
          focal === null || slotAspect === null ? null : { focal, aspect: slotAspect },
        )
  }
  if (!ctx.withPrint) {
    // Kept for the page: the two halves of a double page are one photograph, decoded once.
    const screenKey = 'screen|' + key
    let screen = ctx.prepared.get(screenKey)
    if (screen === undefined) {
      screen = await make(pixelsFor(wMm, SCREEN.dpi), pixelsFor(hMm, SCREEN.dpi), SCREEN.quality, false)
      ctx.prepared.set(screenKey, screen)
    }
    return screen
  }
  let big = ctx.prepared.get(key)
  if (big === undefined) {
    big = await make(pixelsFor(wMm, PRINT.dpi), pixelsFor(hMm, PRINT.dpi), PRINT.quality, true)
    ctx.prepared.set(key, big)
  }
  if (ctx.mode === 'print') return big
  // The screen copy: the printer image at the screen's resolution, or as it is when the photograph has fewer pixels than that.
  const factor = Math.min(
    1,
    pixelsFor(wMm, SCREEN.dpi) / big.width,
    pixelsFor(hMm, SCREEN.dpi) / big.height,
  )
  if (factor === 1) return big
  return reduce(
    big,
    Math.max(1, Math.round(big.width * factor)),
    Math.max(1, Math.round(big.height * factor)),
    SCREEN.quality,
  )
}

/** Puts a prepared photograph in a box, centred (a contained one keeps its own shape). */
export const putImage = (ctx: DrawContext, image: Prepared, rect: Rect): void => {
  const scale = Math.min(rect.w / image.width, rect.h / image.height)
  const w = image.width * scale
  const h = image.height * scale
  ctx.doc.image(image.jpeg, rect.x + (rect.w - w) / 2, rect.y + (rect.h - h) / 2, {
    width: w,
    height: h,
  })
}

export const imageBox = (image: Prepared, rect: Rect): Rect => {
  const scale = Math.min(rect.w / image.width, rect.h / image.height)
  const w = image.width * scale
  const h = image.height * scale
  return { x: rect.x + (rect.w - w) / 2, y: rect.y + (rect.h - h) / 2, w, h }
}

// ------------------------------------------------- images embedded once per document --

export const opened = new WeakMap<PDFKit.PDFDocument, Map<string, unknown>>()

/**
 * An image of the document opened once and reused: `pdfkit` embeds a Buffer image anew at every
 * `image()` call, a `PDFImage` it opened itself only once.
 */
export const sharedImage = (doc: PDFKit.PDFDocument, key: string, bytes: Buffer): unknown => {
  let images = opened.get(doc)
  if (images === undefined) {
    images = new Map()
    opened.set(doc, images)
  }
  let image = images.get(key)
  if (image === undefined) {
    image = (doc as unknown as { openImage(bytes: Buffer): unknown }).openImage(bytes)
    images.set(key, image)
  }
  return image
}
