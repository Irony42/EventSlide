import { GEL_PEN } from '../../../../domain/book/bookCaptionLayout'
import { polaroidRotation, NOIR_TOKENS } from '../../../../domain/book/bookStyles'
import type { PhotoId } from '../../../../domain/shared/ids'
import { clothTexture } from '../bookImages'
import {
  MM,
  TRIM_PT,
  drawText,
  fitText,
  noteOrnament,
  origin,
  toRect,
  type DrawContext,
  type Rect,
  placeOf,
} from './context'
import { imageBox, imageFor, sharedImage } from './images'

/**
 * Album noir (spec 46, 7.1): black pages, photographs held by four corners, captions in gel pen, tracing
 * paper between the chapters, a cloth cover. Everything is flat vector or a generated texture.
 */

/** The tilt of a photograph on its corners, in degrees, from -1 to +1: the Souvenir hash, a quarter as wide. */
export const cornersRotation = (photoId: string): number => polaroidRotation(photoId) / 4

/** A triangular corner: its right angle at (x, y), its legs run `dx` and `dy` (each 1 or -1) for `size`. */
const corner = (ctx: DrawContext, x: number, y: number, dx: 1 | -1, dy: 1 | -1, size: number): void => {
  ctx.doc
    .save()
    .moveTo(x, y)
    .lineTo(x + dx * size, y)
    .lineTo(x, y + dy * size)
    .closePath()
    .fill(NOIR_TOKENS.corner)
    .restore()
}

/** The four corners of a mount, with their rectangles noted so no text may cross one. */
export const drawCorners = (ctx: DrawContext, frame: Rect, size: number): void => {
  const lap = 1 * MM
  const x0 = frame.x - lap
  const y0 = frame.y - lap
  const x1 = frame.x + frame.w + lap
  const y1 = frame.y + frame.h + lap
  corner(ctx, x0, y0, 1, 1, size)
  corner(ctx, x1, y0, -1, 1, size)
  corner(ctx, x1, y1, -1, -1, size)
  corner(ctx, x0, y1, 1, -1, size)
  noteOrnament(ctx, 'corner', { x: x0, y: y0, w: size, h: size })
  noteOrnament(ctx, 'corner', { x: x1 - size, y: y0, w: size, h: size })
  noteOrnament(ctx, 'corner', { x: x1 - size, y: y1 - size, w: size, h: size })
  noteOrnament(ctx, 'corner', { x: x0, y: y1 - size, w: size, h: size })
}

/** The size of a photograph's corners: 7.5 mm on a large one, 0.2 of the short side on a small one. */
export const cornerSize = (frame: Rect): number => Math.min(7.5 * MM, 0.22 * Math.min(frame.w, frame.h))

export interface NoirExtras {
  readonly caption: string | null
  readonly author: string | null
  readonly mission: string | null
}

/**
 * A photograph on its corners, with its caption in gel pen and its credit beneath. The photograph is
 * contained whole, never cropped, never darkened: the white hairline is the edge of the print.
 */
export const drawCornerMount = async (
  ctx: DrawContext,
  id: PhotoId,
  slot: Rect,
  extras: NoirExtras,
): Promise<void> => {
  const { doc, input } = ctx
  const parts = [
    extras.author === null ? null : input.texts.photoBy(extras.author),
    extras.mission === null ? null : input.texts.mission(extras.mission),
  ].filter((line): line is string => line !== null)
  const large = slot.w >= 0.5 * TRIM_PT
  const pen = large ? GEL_PEN.large : GEL_PEN.small
  const creditSize = large ? 12 : 8
  // One line on a large photograph; on a small one the author and the mission each take a line of their own,
  // rather than one line shrunk or cut at the slot's width.
  const lines = large ? (parts.length === 0 ? [] : [parts.join('  ·  ')]) : parts
  const creditH = lines.length * (creditSize + 5)
  const captionH = placeOf(ctx, slot, false, extras.caption !== null).box?.h ?? 0
  const captionStyle = {
    role: 'caption',
    size: pen.size,
    minSize: pen.floor,
    fit: true,
    color: input.colours.ink,
    align: 'center',
  } as const
  // A caption still too long at its floor runs past its box: the photograph gives the room it really takes.
  const captionTakes =
    extras.caption === null || captionH === 0
      ? captionH
      : Math.max(captionH, fitText(ctx, extras.caption, { w: slot.w, h: captionH }, captionStyle).height)
  const gap = captionTakes + creditH === 0 ? 0 : 6
  const room = captionTakes + creditH + gap
  const line = NOIR_TOKENS.mountLine * MM
  // A slot too small for its caption and credit still holds a photograph (at least 4 mm of it): never a negative box.
  const avail: Rect = { x: slot.x, y: slot.y, w: slot.w, h: Math.max(slot.h - room, 2 * line + 4 * MM) }
  const inner: Rect = { x: avail.x + line, y: avail.y + line, w: avail.w - 2 * line, h: avail.h - 2 * line }
  const image = await imageFor(ctx, id, inner, 'contain', slot.w / slot.h)
  const photo = imageBox(image, inner)
  const frame: Rect = { x: photo.x - line, y: photo.y - line, w: photo.w + 2 * line, h: photo.h + 2 * line }
  const cx = frame.x + frame.w / 2
  const cy = frame.y + frame.h / 2
  doc.save()
  doc.rotate(cornersRotation(id), { origin: [cx, cy] })
  doc.rect(frame.x, frame.y, frame.w, frame.h).fill('#ffffff')
  doc.image(image.jpeg, photo.x, photo.y, { width: photo.w, height: photo.h })
  noteOrnament(ctx, 'mount', frame)
  drawCorners(ctx, frame, cornerSize(frame))
  doc.restore()

  let y = frame.y + frame.h + 1 * MM + gap
  if (extras.caption !== null) {
    drawText(ctx, extras.caption, { x: slot.x, y, w: slot.w, h: captionH }, captionStyle)
    y += captionTakes
  }
  for (const credit of lines) {
    drawText(ctx, credit, { x: slot.x, y, w: slot.w, h: creditSize + 5 }, {
      role: 'authors',
      size: creditSize,
      minSize: 6,
      color: NOIR_TOKENS.soft,
      align: 'center',
      noBreak: true,
    })
    y += creditSize + 5
  }
}

// ------------------------------------------------------------------ cloth --

/** The cloth of a cover, edge to edge (bleed included). */
export const drawCloth = async (ctx: DrawContext): Promise<void> => {
  const { doc } = ctx
  const size = TRIM_PT + 2 * origin(ctx)
  doc.rect(0, 0, size, size).fill(NOIR_TOKENS.cloth)
  const tile = await clothTexture()
  const edge = 192 * 0.45
  for (let x = 0; x < size; x += edge) {
    for (let y = 0; y < size; y += edge) {
      doc.image(sharedImage(doc, 'cloth', tile) as never, x, y, { width: edge, height: edge })
    }
  }
}

/** A flat gilt rule, centred. */
export const giltRule = (ctx: DrawContext, centreX: number, y: number, width: number): void => {
  ctx.doc
    .save()
    .rect(centreX - width / 2, y, width, 0.35 * MM)
    .fill(NOIR_TOKENS.gilt)
    .restore()
}

/** The photograph of the cover on its corners: cropped to its box, a hairline, four corners, never darkened. */
export const drawCoverMount = async (ctx: DrawContext, id: PhotoId | null, frame: Rect, size: number): Promise<void> => {
  const { doc } = ctx
  const cx = frame.x + frame.w / 2
  const cy = frame.y + frame.h / 2
  doc.save()
  doc.rotate(id === null ? 0 : cornersRotation(id), { origin: [cx, cy] })
  if (id !== null) {
    const image = await imageFor(ctx, id, frame, 'cover')
    const line = NOIR_TOKENS.mountLine * MM
    doc.rect(frame.x, frame.y, frame.w, frame.h).fill('#ffffff')
    doc.image(image.jpeg, frame.x + line, frame.y + line, { width: frame.w - 2 * line, height: frame.h - 2 * line })
  }
  noteOrnament(ctx, 'mount', frame)
  drawCorners(ctx, frame, size)
  doc.restore()
}

// -------------------------------------------------------------- glassine --

/**
 * A chapter opens on a sheet of tracing paper laid in the album (spec 46, 7.1): a pale page, a thin
 * frame, the Roman numeral large in black, the chapter's name, a rule in the theme's accent darkened to
 * read on the paper, and its hours and count. Painted over the whole page, bleed included.
 */
/** The sheet and its frame. */
export const drawGlassineSheet = (ctx: DrawContext): void => {
  const { doc } = ctx
  const size = TRIM_PT + 2 * origin(ctx)
  doc.rect(0, 0, size, size).fill(NOIR_TOKENS.glass)
  const mm = (value: number): number => (value / 210) * 100
  const frame = toRect(ctx, { x: mm(12), y: mm(12), w: mm(186), h: mm(186) })
  doc.save().rect(frame.x, frame.y, frame.w, frame.h).lineWidth(0.25 * MM).strokeColor(NOIR_TOKENS.glassInk).stroke().restore()
  noteOrnament(ctx, 'glassine', frame)
}

export const drawGlassine = (ctx: DrawContext, numeral: string, title: string, subtitle: string): void => {
  const { doc, input } = ctx
  drawGlassineSheet(ctx)
  const mm = (value: number): number => (value / 210) * 100
  const at = (x: number, y: number, w: number, h: number): Rect => toRect(ctx, { x: mm(x), y: mm(y), w: mm(w), h: mm(h) })
  drawText(ctx, numeral, at(30, 28, 150, 60), {
    role: 'title',
    size: 130,
    minSize: 60,
    fit: true,
    noBreak: true,
    color: NOIR_TOKENS.glassInk,
    align: 'center',
    valign: 'middle',
  })
  drawText(ctx, title, at(30, 92, 150, 18), {
    role: 'title',
    size: 32,
    minSize: 14,
    fit: true,
    color: NOIR_TOKENS.glassInk,
    align: 'center',
    valign: 'middle',
  })
  const rule = at(94, 113, 22, 0.9)
  doc.save().rect(rule.x, rule.y, rule.w, rule.h).fill(input.colours.accentOnGlass).restore()
  drawText(ctx, subtitle, at(30, 120, 150, 30), {
    role: 'authors',
    size: 12,
    minSize: 9,
    fit: true,
    color: NOIR_TOKENS.glassSoft,
    align: 'center',
  })
}
