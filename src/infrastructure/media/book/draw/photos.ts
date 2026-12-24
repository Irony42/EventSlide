import type { PlanPage } from '../../../../domain/book/bookPlan'
import { BLEED_BAND, polaroidBand } from '../../../../domain/book/bookCaptionLayout'
import { type GridCell } from '../../../../domain/book/bookGridCaption'
import {
  POLAROID_MISSION,
  POLAROID_NAME,
  polaroidBandLines,
  polaroidNameLine,
  settlePolaroidName,
} from '../../../../domain/book/bookPolaroid'
import { polaroidRotation, tiltedSlotHeight } from '../../../../domain/book/bookStyles'
import { FOLIO_CLEAR_Y } from '../../../../domain/book/bookFolio'
import { BOOK_TEMPLATES, type TemplateId, type TemplateSlot } from '../../../../domain/book/bookTemplates'
import { isContained, slotForStyle } from '../../../../domain/book/bookSlots'
import type { PhotoId } from '../../../../domain/shared/ids'
import { shadowImage, type Prepared } from '../bookImages'
import { TRIM_PT, body, drawText, faceFor, loud, noteOrnament, origin, placeOf, toRect, type DrawContext, type Rect } from './context'
import { imageBox, imageFor, putImage, sharedImage } from './images'
import { sheetBox } from './furniture'
import { drawCornerMount } from './noir'
import { drawSticker } from './collection'
import { drawFrameMount } from './planche'
import { drawWhiteFrame } from './gazette'
import { drawDuotonePhoto, drawDuotoneWideHalf } from './riso'

export interface PhotoExtras {
  readonly caption: string | null
  readonly author: string | null
  readonly mission: string | null
  readonly hearts: number
  /** The hour of the photograph, for the styles that print one (`PageTexts.times`). */
  readonly time?: string | null
  /** Spec 53, P9: where the photograph and its words go on a page of several (Classique, Magazine). */
  readonly under?: GridCell
}

export const heart = (doc: PDFKit.PDFDocument, x: number, y: number, size: number, color: string): void => {
  const s = size / 20
  doc
    .save()
    .translate(x, y)
    .scale(s)
    .path('M10 18 C-6 6 2 -4 10 4 C18 -4 26 6 10 18 Z')
    .fill(color)
    .restore()
}

export const slotFor = (ctx: DrawContext, template: TemplateId, index: number): TemplateSlot =>
  slotForStyle(ctx.input.style, template, index)

/** `BookTextMeasurer.authorAdvances`, on the document being drawn. */
const authorAdvancesOf = (ctx: DrawContext, name: string): number[] => {
  ctx.doc.font(faceFor(ctx, 'authors', name)).fontSize(100)
  return Array.from(name, (char) => ctx.doc.widthOfString(char) / 100)
}

/**
 * A polaroid: the white frame **follows the photograph** (whole, never cropped), so there are no white
 * bands whatever the shape; the caption is written in the bottom band; the frame is centred in the
 * slot and tilted about its own centre.
 */
/** The border and the caption band of a polaroid in a slot, and the room left for the photograph. */
export const polaroidRoom = (
  slot: Rect,
  nameRoom = 0,
): { pad: number; band: number; avail: Rect } => {
  const pad = 0.04 * Math.min(slot.w, slot.h)
  const band = polaroidBand(slot.h)
  return {
    pad,
    band,
    avail: { x: slot.x, y: slot.y, w: slot.w - 2 * pad, h: slot.h - pad - band - nameRoom },
  }
}

/**
 * The frame that hugs a photograph of this shape: the photograph is as large as the room allows
 * without being cropped, the white border is the same on three sides and the band is under it, and
 * the whole is centred in the slot, so no shape of photograph leaves a white margin inside the frame.
 * `cut` takes that much off the slot's foot, from the photograph alone: the band keeps the caption's size.
 */
export const polaroidFrame = (
  slot: Rect,
  image: { readonly width: number; readonly height: number },
  cut = 0,
  nameRoom = 0,
): { frame: Rect; photo: Rect } => {
  const { pad, band, avail } = polaroidRoom(slot, nameRoom)
  const size = imageBox(image as Prepared, { ...avail, h: avail.h - cut })
  const w = size.w + 2 * pad
  const h = size.h + pad + band + nameRoom
  const frame: Rect = { x: slot.x + (slot.w - w) / 2, y: slot.y + (slot.h - cut - h) / 2, w, h }
  return { frame, photo: { x: frame.x + pad, y: frame.y + pad, w: size.w, h: size.h } }
}

export const drawPolaroid = async (
  ctx: DrawContext,
  id: PhotoId,
  slot: Rect,
  extras: PhotoExtras,
): Promise<void> => {
  const { doc, input } = ctx
  const used = extras.caption !== null || extras.mission !== null
  const { band, avail } = polaroidRoom(slot, used && extras.author !== null ? POLAROID_NAME.h : 0)
  const place = placeOf(ctx, slot, false, extras.caption !== null)
  const image = await imageFor(ctx, id, avail, 'contain', slot.w / slot.h)
  const degrees = polaroidRotation(id)
  // The tilted card stays off the folio's line.
  const floor = origin(ctx) + (FOLIO_CLEAR_Y / 100) * TRIM_PT
  const framed = (room: number) => {
    const flat = polaroidFrame(slot, image, 0, room).frame
    return polaroidFrame(slot, image, slot.h - tiltedSlotHeight(slot, flat, degrees, floor), room)
  }
  const signature = settlePolaroidName(
    extras.author,
    extras.author === null ? [] : authorAdvancesOf(ctx, extras.author),
    used,
    band,
    (room) => framed(room).photo.w,
  )
  const { frame, photo } = framed(signature.room)
  const cx = frame.x + frame.w / 2
  const cy = frame.y + frame.h / 2
  doc.save()
  doc.rotate(degrees, { origin: [cx, cy] })
  doc.image(sharedImage(doc, 'shadow', await shadowImage()) as never, frame.x - frame.w * 0.15, frame.y - frame.h * 0.1, {
    width: frame.w * 1.3,
    height: frame.h * 1.3,
  })
  doc.rect(frame.x, frame.y, frame.w, frame.h).fill('#ffffff')
  noteOrnament(ctx, 'polaroid', frame)
  doc.image(image.jpeg, photo.x, photo.y, { width: photo.w, height: photo.h })
  noteOrnament(ctx, 'print', photo)
  const lines = polaroidBandLines(band, extras.caption !== null, extras.mission !== null)
  const under = photo.y + photo.h
  if (extras.caption !== null && place.box !== null) {
    drawText(
      ctx,
      extras.caption,
      { x: photo.x, y: under + lines.caption.top, w: photo.w, h: lines.caption.h },
      {
        role: 'body',
        size: 16,
        minSize: 6,
        fit: true,
        color: input.colours.ink,
        align: 'center',
        valign: 'middle',
      },
    )
  }
  // The host's mission in the white band, under the caption: nothing is laid over the photograph.
  if (extras.mission !== null && lines.mission !== null) {
    drawText(
      ctx,
      input.texts.mission(extras.mission),
      { x: photo.x, y: under + lines.mission.top, w: photo.w, h: lines.mission.h },
      {
        role: 'authors',
        size: POLAROID_MISSION.size,
        minSize: POLAROID_MISSION.floor,
        noBreak: true,
        color: input.colours.accentText,
        align: 'center',
        valign: 'middle',
      },
    )
  }
  if (signature.name !== null) {
    const { lines: names, size, h } = signature.name
    const at = polaroidNameLine(band, used, h)
    const pitch = at.h / names.length
    for (const [i, name] of names.entries()) {
      drawText(ctx, name, { x: photo.x, y: under + at.top + i * pitch, w: photo.w, h: pitch }, {
        role: 'authors',
        size,
        minSize: POLAROID_NAME.floor,
        noBreak: true,
        color: input.colours.ink,
        align: 'right',
        valign: 'middle',
      })
    }
  }
  // The tape in the theme's colour on the top edge (it is not read, so the light tone stays).
  doc.save()
  doc.rotate(-4, { origin: [cx, frame.y] })
  doc
    .opacity(0.85)
    .rect(cx - frame.w * 0.14, frame.y - frame.h * 0.02, frame.w * 0.28, frame.h * 0.045)
    .fill(input.colours.accent)
  doc.restore()
  doc.restore()
}

/** One photograph of a slot, drawn the way the style draws it. */
export const drawPhoto = async (
  ctx: DrawContext,
  id: PhotoId,
  template: TemplateId,
  index: number,
  extras: PhotoExtras,
): Promise<void> => drawPhotoIn(ctx, id, template, slotFor(ctx, template, index), extras)

/** The same, in a slot the caller chose (a cell of a mission sheet): the style mounts the photograph as it always does. */
export const drawPhotoIn = async (
  ctx: DrawContext,
  id: PhotoId,
  template: TemplateId,
  slot: TemplateSlot,
  extras: PhotoExtras,
): Promise<void> => {
  const { doc, input } = ctx
  const style = input.style
  const under = extras.under
  const rect = toRect(ctx, under?.photo ?? slot, BOOK_TEMPLATES[template].span)
  const contain = isContained(style, template, slot)

  if (style.mount === 'corners' && template !== 'wide') {
    await drawCornerMount(ctx, id, rect, extras)
    return
  }
  if (style.mount === 'frame' && template !== 'wide') {
    await drawFrameMount(ctx, id, rect, extras)
    return
  }
  if (style.mount === 'whiteFrame' && template !== 'wide') {
    await drawWhiteFrame(ctx, id, rect, extras)
    return
  }
  if (style.mount === 'sticker' && template !== 'wide') {
    await drawSticker(ctx, id, rect, extras, slot.role === 'hero' && rect.w >= 0.5 * TRIM_PT)
    return
  }
  if (style.mount === 'duotone' && template !== 'wide') {
    await drawDuotonePhoto(ctx, id, rect, template, slot.role === 'hero', contain, extras)
    return
  }
  if (style.mount === 'polaroid' && template !== 'wide') {
    await drawPolaroid(ctx, id, rect, extras)
    return
  }

  // Magazine runs a full page and a double page to the edge, bleed included.
  const bleeds = style.fullBleed && (template === 'full' || template === 'wide')
  const target: Rect = bleeds
    ? {
        x: rect.x - origin(ctx),
        y: rect.y - origin(ctx),
        w: rect.w + 2 * origin(ctx),
        h: rect.h + 2 * origin(ctx),
      }
    : rect
  const image = await imageFor(ctx, id, target, contain ? 'contain' : 'cover', rect.w / rect.h)
  putImage(ctx, image, target)

  const shown = contain ? imageBox(image, target) : target
  // Where the photograph's own corner is: a bleeding one runs past the trim, so its corner is the page's.
  const corner = bleeds ? rect : shown
  noteOrnament(ctx, bleeds ? 'bleed' : 'print', bleeds ? rect : shown)
  const place = placeOf(ctx, rect, false, extras.caption !== null, template)
  const below: Rect = { x: rect.x, y: shown.y + shown.h + 4, w: rect.w, h: 0.07 * TRIM_PT }
  if (template === 'single' || (template === 'full' && style.fullTemplate === 'single')) {
    let y = shown.y + shown.h + 6
    if (extras.caption !== null && place.box !== null) {
      y += drawText(ctx, extras.caption, { ...below, y, h: place.box.h }, {
        role: 'body',
        size: 11,
        fit: true,
        minSize: 9,
        color: input.colours.ink,
        align: 'center',
      })
      y += 3
    }
    if (extras.author !== null) {
      y += drawText(ctx, extras.author, { ...below, y, h: 14 }, {
        role: 'authors',
        size: body(ctx, 9),
        color: input.colours.accentText,
        align: 'center',
      })
    }
    if (extras.mission !== null) {
      drawText(ctx, input.texts.mission(extras.mission), { ...below, y: y + 3, h: 14 }, {
        role: 'body',
        size: 9,
        color: input.colours.ink,
        align: 'center',
      })
    }
  } else if (bleeds && (extras.caption !== null || extras.author !== null)) {
    // The caption's own box is the band's less its first 6 pt; with only an author the band is the same.
    const text = placeOf(ctx, rect, false, true, template).box!
    const band: Rect = {
      x: rect.x,
      y: rect.y + rect.h - BLEED_BAND * TRIM_PT,
      w: rect.w,
      h: BLEED_BAND * TRIM_PT,
    }
    // A shade that rises from the foot (into the bleed), not a flat grey strip: the line stands at its foot.
    const foot = target.y + target.h
    const shade = doc.linearGradient(0, band.y, 0, foot)
    shade.stop(0, '#000000', 0).stop(1, '#000000', 0.65)
    doc.save().rect(target.x, band.y, target.w, foot - band.y).fill(shade).restore()
    noteOrnament(ctx, 'band', band)
    // The name on a line of its own, so it is not read as the end of the caption.
    drawText(ctx, [extras.caption, extras.author].filter(Boolean).join('\n'), { x: rect.x + text.x, y: rect.y + text.y, w: text.w, h: text.h }, {
      role: 'body',
      size: 11,
      fit: true,
      minSize: 9,
      color: '#ffffff',
      valign: 'bottom',
    })
  } else if (under !== undefined) {
    if (under.caption !== null) {
      drawText(ctx, under.caption.text, toRect(ctx, under.caption.box), {
        role: 'body',
        size: under.caption.size,
        color: input.colours.ink,
        align: 'center',
      })
    }
    if (under.credit !== null) {
      drawText(ctx, under.credit.text, toRect(ctx, under.credit.box), {
        role: 'authors',
        size: under.credit.size,
        color: input.colours.accentText,
        align: 'center',
      })
    }
  }
  if (style.heartsBadge && extras.hearts > 0 && slot.role === 'hero') {
    const badge: Rect = { x: corner.x + 8, y: corner.y + 8, w: 38, h: 16 }
    doc.roundedRect(badge.x, badge.y, badge.w, badge.h, 8).fill(input.colours.accentStrong)
    noteOrnament(ctx, 'badge', badge)
    heart(doc, badge.x + 6, badge.y + 3.5, 9, '#ffffff')
    drawText(ctx, String(extras.hearts), { x: badge.x + 18, y: badge.y + 3.5, w: 18, h: 10 }, {
      role: 'authors',
      size: 8,
      color: '#ffffff',
    })
  }
}

export const drawFavourites = async (ctx: DrawContext, page: PlanPage): Promise<void> => {
  const { input, texts } = ctx
  drawText(ctx, input.texts.favourites, sheetBox(ctx, 15, 4.9, 70, 2.8), {
    role: 'authors',
    kicker: loud(ctx),
    size: 8.5,
    color: input.colours.accentText,
    align: 'center',
  })
  for (const [i, slot] of page.slots.entries()) {
    await drawPhoto(ctx, slot.photoId, 'favourites', i, {
      caption: null,
      author: texts.authors[i] ?? null,
      mission: null,
      hearts: 0,
    })
  }
}

/** One half of a photograph spread over two pages: the whole photograph, clipped to the page. */
export const drawWideHalf = async (
  ctx: DrawContext,
  id: PhotoId,
  half: 'left' | 'right',
  extras: PhotoExtras,
): Promise<void> => {
  if (ctx.input.style.mount === 'duotone') return drawDuotoneWideHalf(ctx, id, half, extras)
  const { doc } = ctx
  // Both pages, bleed included on the outer edges (the printer's layflat spread): the left page shows from 0, the right one from
  // `TRIM_PT` on, the gutter being the middle of the photograph. On screen there is no bleed and this is the two cut pages.
  const whole: Rect = {
    x: 0,
    y: 0,
    w: 2 * TRIM_PT + 2 * origin(ctx),
    h: TRIM_PT + 2 * origin(ctx),
  }
  const image = await imageFor(ctx, id, whole, 'cover')
  const size = TRIM_PT + 2 * origin(ctx)
  doc.save()
  doc.rect(0, 0, size, size).clip()
  // One photograph on two pages: opened once in the document, drawn twice.
  doc.image(sharedImage(doc, 'wide:' + id, image.jpeg) as never, half === 'left' ? whole.x : whole.x - TRIM_PT, whole.y, {
    width: whole.w,
    height: whole.h,
  })
  doc.restore()
  const place = placeOf(ctx, { x: 0, y: 0, w: 2 * TRIM_PT, h: TRIM_PT }, true, extras.caption !== null, 'wide')
  if (half === 'right' && extras.caption !== null && place.box !== null) {
    const at = place.box
    drawText(ctx, extras.caption, { x: origin(ctx) + at.x - TRIM_PT, y: origin(ctx) + at.y, w: at.w, h: at.h }, {
      role: 'body',
      size: 10,
      color: '#ffffff',
    })
  }
}
