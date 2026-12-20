import type { PhotoId } from '../../../../domain/shared/ids'
import { pixelsFor, prepareContain, prepareCover, reduce, type Prepared } from '../bookImages'
import { MM, type DrawContext, type Rect } from './context'

/** Resolution and quality of each file (spec 26, 4.8). */
const SCREEN = { dpi: 150, quality: 82 } as const
const PRINT = { dpi: 300, quality: 90 } as const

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
): Promise<Prepared> => {
  const bytes = ctx.bytes.get(id) as Uint8Array
  // The crop the host aimed (spec 47, 4.10) is part of what was prepared: two crops of one photograph are two images.
  const focal = fit === 'cover' ? (ctx.input.host?.focal[id] ?? null) : null
  const key = keyOf(id, rect, fit) + (focal === null ? '' : `|${focal.x},${focal.y},${focal.zoom ?? 1}`)
  const wMm = rect.w / MM
  const hMm = rect.h / MM
  const make = (source: Uint8Array, w: number, h: number, quality: number): Promise<Prepared> =>
    fit === 'cover' ? prepareCover(source, w, h, quality, focal) : prepareContain(source, w, h, quality)
  if (!ctx.withPrint) {
    // Kept for the page: the two halves of a double page are one photograph, decoded once.
    const screenKey = 'screen|' + key
    let screen = ctx.prepared.get(screenKey)
    if (screen === undefined) {
      screen = await make(bytes, pixelsFor(wMm, SCREEN.dpi), pixelsFor(hMm, SCREEN.dpi), SCREEN.quality)
      ctx.prepared.set(screenKey, screen)
    }
    return screen
  }
  let big = ctx.prepared.get(key)
  if (big === undefined) {
    big = await make(bytes, pixelsFor(wMm, PRINT.dpi), pixelsFor(hMm, PRINT.dpi), PRINT.quality)
    ctx.prepared.set(key, big)
  }
  if (ctx.mode === 'print') return big
  const ratio = SCREEN.dpi / PRINT.dpi
  return reduce(
    big,
    Math.max(1, Math.round(big.width * ratio)),
    Math.max(1, Math.round(big.height * ratio)),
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
