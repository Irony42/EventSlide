import { chapterSubtitleText } from '../../../../domain/book/bookChapters'
import { chapterTitleWith } from '../../../../domain/book/bookHostTexts'
import type { BookPlan, PlanPage } from '../../../../domain/book/bookPlan'
import { PLANCHE_TOKENS } from '../../../../domain/book/bookStyles'
import { frameCaptionSpan } from '../../../../domain/book/bookCaptionLayout'
import { BOOK_TEMPLATES, CONTACT_STRIP } from '../../../../domain/book/bookTemplates'
import type { PhotoId } from '../../../../domain/shared/ids'
import { MM, TRIM_PT, drawText, noteOrnament, placeOf, toRect, type DrawContext, type Rect } from './context'
import { imageBox, imageFor, putImage } from './images'
import { textBox } from './furniture'
import type { PhotoExtras } from './photos'

/**
 * Planche-contact (spec 46, 7.2): a contact sheet of six strips of six frames opens each chapter, the views
 * circled in pencil are enlarged on the pages after it, and every enlargement carries its view number
 * ("14A"), the hour and the first name. Everything is flat vector: the film, the sprocket holes, the pencil.
 */

const circledOf = new WeakMap<BookPlan, ReadonlySet<string>>()

/** The photographs circled on some sheet of the plan: the ones their enlargement is lettered "A". */
export const circledIds = (plan: BookPlan): ReadonlySet<string> => {
  let ids = circledOf.get(plan)
  if (ids === undefined) {
    ids = new Set(plan.pages.flatMap((page) => page.circled ?? []))
    circledOf.set(plan, ids)
  }
  return ids
}

/** "14", or "14A" for the enlargement of a circled view: the number is the photograph's rank among the book's. */
export const viewLabel = (ctx: DrawContext, id: PhotoId, enlarged: boolean): string => {
  const rank = ctx.input.numbers.selectionNumbers[id]
  return rank === undefined ? '' : `${rank}${enlarged ? 'A' : ''}`
}

// ----------------------------------------------------------------- pencil --

const seedOf = (text: string): (() => number) => {
  let state = 0x811c9dc5
  for (let i = 0; i < text.length; i += 1) {
    state ^= text.charCodeAt(i)
    state = Math.imul(state, 0x01000193) >>> 0
  }
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * The points of a pencil circle round a rectangle: a trembling ellipse seeded by the photograph's id, that
 * runs past its starting point as a hand does. The same id always gives the same circle.
 */
export const pencilCircle = (seed: string, rect: Rect, steps = 26): readonly { x: number; y: number }[] => {
  const random = seedOf(seed)
  const cx = rect.x + rect.w / 2
  const cy = rect.y + rect.h / 2
  const start = random() * Math.PI * 2
  const overshoot = 0.35 + random() * 0.35
  const sweep = Math.PI * 2 + overshoot
  const grow = 0.05 + random() * 0.04
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps
    const angle = start + sweep * t
    // The radius drifts outward as the hand goes round, and trembles a little.
    const radius = 1 + grow * t + (random() - 0.5) * 0.05
    return { x: cx + (rect.w / 2) * radius * Math.cos(angle), y: cy + (rect.h / 2) * radius * Math.sin(angle) }
  })
}

/** The farthest the hand can drift from the ideal ellipse (growth 0.09 plus tremble 0.025, with a margin). */
const PENCIL_REACH = 1.12
/** How far a circle may go past the sides of its frame: under half the gap to the next frame (2.5 mm). */
const PENCIL_SIDE = 1 * MM

/**
 * The ellipse a circle is drawn on: wide enough to ring the frame, never past `PENCIL_SIDE` beyond its sides (two
 * neighbours stay apart) and never below its bottom edge (the view number sits just under it).
 */
export const pencilRect = (around: Rect): Rect => {
  const halfW = (around.w / 2 + PENCIL_SIDE) / PENCIL_REACH
  const halfH = around.h / 2 / PENCIL_REACH
  const cx = around.x + around.w / 2
  const cy = around.y + around.h / 2
  return { x: cx - halfW, y: cy - halfH, w: 2 * halfW, h: 2 * halfH }
}

/** The box a drawn circle occupies. */
export const boundsOf = (points: readonly { x: number; y: number }[]): Rect => {
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}

export const drawPencil = (
  ctx: DrawContext,
  id: PhotoId,
  around: Rect,
  pen: { readonly color: string; readonly width: number } = { color: ctx.input.colours.accentStrong, width: 1.2 },
): void => {
  const { doc } = ctx
  const points = pencilCircle(id, pencilRect(around))
  noteOrnament(ctx, 'pencil', boundsOf(points))
  const trace = (): void => {
    const first = points[0]!
    doc.moveTo(first.x, first.y)
    for (let i = 1; i < points.length - 1; i += 1) {
      const p = points[i]!
      const next = points[i + 1]!
      doc.quadraticCurveTo(p.x, p.y, (p.x + next.x) / 2, (p.y + next.y) / 2)
    }
    const last = points[points.length - 1]!
    doc.lineTo(last.x, last.y)
  }
  // A pale underlay, then the pencil, so the circle reads on a dark photograph too.
  doc.save().lineCap('round').lineJoin('round')
  trace()
  doc.lineWidth(pen.width + 1.4).strokeColor('#ffffff').opacity(0.55).stroke()
  doc.restore()
  doc.save().lineCap('round').lineJoin('round')
  trace()
  doc.lineWidth(pen.width).strokeColor(pen.color).stroke()
  doc.restore()
}

// ------------------------------------------------------------ contact sheet --

const filmBand = (ctx: DrawContext, rect: Rect): void => {
  ctx.doc.save().rect(rect.x, rect.y, rect.w, rect.h).fill(PLANCHE_TOKENS.film).restore()
  noteOrnament(ctx, 'strip', rect)
}

export const drawContactSheet = async (ctx: DrawContext, page: PlanPage): Promise<void> => {
  const { doc, input } = ctx
  const chapter = input.plan.chapters[page.chapter ?? 0]
  if (chapter !== undefined) {
    drawText(ctx, input.texts.plate(chapter.index + 1), textBox(ctx, 'contactSheet', 0), {
      role: 'title',
      size: 24,
      fit: true,
      minSize: 14,
      color: input.colours.ink,
    })
    drawText(ctx, chapterTitleWith(chapter, input.language, input.host, input.programme), textBox(ctx, 'contactSheet', 1), {
      role: 'authors',
      size: 17,
      fit: true,
      minSize: 9,
      color: input.colours.accentText,
    })
    const meta = `${input.texts.views(page.slots.length, chapter.photoCount)}\n${chapterSubtitleText(chapter, input.timeZone, input.language).split(' · ')[0]}`
    drawText(ctx, meta, textBox(ctx, 'contactSheet', 2), {
      role: 'authors',
      size: 12,
      fit: true,
      minSize: 9,
      color: input.colours.ink,
      align: 'right',
      lineGap: 2,
    })
  }
  const rows = Math.ceil(page.slots.length / 6)
  const circled = new Set(page.circled ?? [])
  for (let row = 0; row < rows; row += 1) {
    filmBand(ctx, toRect(ctx, { x: CONTACT_STRIP.x, y: CONTACT_STRIP.y(row), w: CONTACT_STRIP.w, h: CONTACT_STRIP.h }))
  }
  // The frames the last strip leaves unused are dark film.
  for (let i = page.slots.length; i < rows * 6; i += 1) {
    const frame = toRect(ctx, BOOK_TEMPLATES.contactSheet.slots[i]!)
    doc.save().rect(frame.x, frame.y, frame.w, frame.h).fill('#2b2b2b').restore()
  }
  for (const [i, slot] of page.slots.entries()) {
    const frame = toRect(ctx, BOOK_TEMPLATES.contactSheet.slots[i]!)
    putImage(ctx, await imageFor(ctx, slot.photoId, frame, 'cover'), frame)
    drawText(ctx, viewLabel(ctx, slot.photoId, false), { x: frame.x, y: frame.y + frame.h + 0.2 * MM, w: frame.w, h: 3.2 * MM }, {
      role: 'authors',
      size: 6.5,
      color: PLANCHE_TOKENS.amber,
      align: 'left',
    })
  }
  for (const [i, slot] of page.slots.entries()) {
    if (circled.has(slot.photoId)) drawPencil(ctx, slot.photoId, toRect(ctx, BOOK_TEMPLATES.contactSheet.slots[i]!))
  }
  if (circled.size > 0) {
    drawText(ctx, input.texts.circledNote, textBox(ctx, 'contactSheet', 3), {
      role: 'body',
      size: 9,
      fit: true,
      minSize: 7,
      color: PLANCHE_TOKENS.soft,
    })
  }
}

// ------------------------------------------------------------- frame mount --

/**
 * An enlargement, or a photograph on a normal page of the style: the print whole inside a thin frame, and under it
 * its view number in amber on a film chip, the hour and the first name, then its caption.
 */
export const drawFrameMount = async (
  ctx: DrawContext,
  id: PhotoId,
  slot: Rect,
  extras: PhotoExtras,
): Promise<void> => {
  const { doc, input } = ctx
  const large = slot.w >= 0.5 * TRIM_PT
  const chipH = large ? 15 : 11
  const size = large ? 10 : 7.5
  const captionH = placeOf(ctx, slot, false, extras.caption !== null).box?.h ?? 0
  const room = chipH + 4 + captionH + (captionH > 0 ? 2 : 0)
  const avail: Rect = { x: slot.x, y: slot.y, w: slot.w, h: Math.max(slot.h - room, 6 * MM) }
  const line = 0.3 * MM
  const image = await imageFor(ctx, id, avail, 'contain', slot.w / slot.h)
  const photo = imageBox(image, avail)
  doc.image(image.jpeg, photo.x, photo.y, { width: photo.w, height: photo.h })
  doc.save().rect(photo.x, photo.y, photo.w, photo.h).lineWidth(line).strokeColor(input.colours.ink).stroke().restore()
  noteOrnament(ctx, 'frame', photo)

  const label = viewLabel(ctx, id, circledIds(input.plan).has(id))
  const top = photo.y + photo.h + 4
  const chipW = Math.max(chipH * 1.8, label.length * size * 0.7 + 8)
  const chip: Rect = { x: photo.x, y: top, w: chipW, h: chipH }
  doc.save().rect(chip.x, chip.y, chip.w, chip.h).fill(PLANCHE_TOKENS.film).restore()
  noteOrnament(ctx, 'chip', chip)
  drawText(ctx, label, { x: chip.x + 3, y: chip.y + (chipH - size * 1.2) / 2, w: chip.w - 6, h: size * 1.25 }, {
    role: 'authors',
    size,
    color: PLANCHE_TOKENS.amber,
    align: 'center',
    noBreak: true,
    minSize: 6,
  })
  const line2 = [extras.time, extras.author].filter((part): part is string => part !== null).join('  ')
  drawText(ctx, line2, { x: chip.x + chip.w + 6, y: top + (chipH - size * 1.2) / 2, w: Math.max(slot.w - chip.w - 6 - (photo.x - slot.x), 20), h: size * 1.25 }, {
    role: 'authors',
    size,
    color: input.colours.ink,
    noBreak: true,
    minSize: 6,
  })
  if (extras.caption !== null) {
    drawText(ctx, extras.caption, { ...frameCaptionSpan(slot, photo.x, large), y: top + chipH + 2, h: captionH }, {
      role: 'body',
      size: large ? 11 : 8,
      fit: true,
      minSize: 6,
      color: PLANCHE_TOKENS.soft,
    })
  }
}
