import { luminanceOfHex } from '../../../../domain/book/bookColours'
import {
  guestbookPlacesFor,
  type GuestbookDrawnObject,
  type GuestbookLayout,
  type GuestbookPlace,
} from '../../../../domain/book/bookGuestbook'
import { mixHex } from '../../../../domain/book/bookRiso'
import { drawColumns } from './columns'
import { MM, body, drawText, noteOrnament, toRect, type DrawContext, type Rect } from './context'
import { rule } from './furniture'

/**
 * Spec 49, D1 (PR 4): the guest book drawn as objects, on the geometry of `bookGuestbook.ts` (the preview and the proof read
 * the same boxes). Every object is opaque (no transparency: the printer version of Riso has none). A message is shrunk to
 * the style's floor in its box; the domain puts a message too long for a small place alone on a page, in the solo place, so
 * a text is never cut. A page holding one message draws the solo place.
 */

/** The paper of an object: lighter than the page, or cream on a dark page (Album noir), with ink that reads on it. */
const stockOf = (ctx: DrawContext): { stock: string; ink: string; edge: string; shadow: string; dark: boolean } => {
  const { paper, ink } = ctx.input.colours
  const dark = luminanceOfHex(paper) < 0.179
  const stock = dark ? '#f1ebdd' : mixHex(paper, '#ffffff', 0.55)
  const inkOn = dark ? '#1f1d1a' : ink
  return {
    stock,
    ink: inkOn,
    edge: mixHex(stock, inkOn, 0.35),
    shadow: dark ? '#000000' : mixHex(paper, '#000000', 0.14),
    dark,
  }
}

const rectOf = (ctx: DrawContext, box: GuestbookPlace['frame']): Rect => toRect(ctx.mode, box)

const fillRect = (ctx: DrawContext, r: Rect, colour: string, stroke?: string): void => {
  const { doc } = ctx
  doc.save()
  doc.rect(r.x, r.y, r.w, r.h)
  if (stroke === undefined) doc.fill(colour)
  else doc.lineWidth(0.5).fillAndStroke(colour, stroke)
  doc.restore()
}

const line = (ctx: DrawContext, x1: number, y1: number, x2: number, y2: number, colour: string, width: number): void => {
  ctx.doc.save().moveTo(x1, y1).lineTo(x2, y2).lineWidth(width).strokeColor(colour).stroke().restore()
}

/** The sheet itself: a shadow, then the stock with a thin edge. The sheet is an ornament its texts sit on. */
const sheet = (ctx: DrawContext, frame: Rect, fill: string, edge: string, shadow: string): void => {
  fillRect(ctx, { x: frame.x + 1.2 * MM, y: frame.y + 1.2 * MM, w: frame.w, h: frame.h }, shadow)
  fillRect(ctx, frame, fill, edge)
  noteOrnament(ctx, 'sheet', frame)
}

const decorate = (ctx: DrawContext, object: GuestbookDrawnObject, place: GuestbookPlace, solo: boolean): void => {
  const s = stockOf(ctx)
  const { accent } = ctx.input.colours
  const f = rectOf(ctx, place.frame)
  const text = rectOf(ctx, place.text)
  const author = rectOf(ctx, place.author)
  switch (object) {
    case 'postcards': {
      sheet(ctx, f, s.stock, s.edge, s.shadow)
      const divider = (text.x + text.w + author.x) / 2
      line(ctx, divider, f.y + 6 * MM, divider, f.y + f.h - 6 * MM, s.edge, 0.5)
      const w = f.w * 0.13
      const stamp = { x: f.x + f.w - 6 * MM - w, y: f.y + 6 * MM, w, h: w * 1.2 }
      fillRect(ctx, stamp, mixHex(s.stock, accent, 0.35), mixHex(accent, '#000000', 0.3))
      fillRect(ctx, { x: stamp.x + 1.5 * MM, y: stamp.y + 1.5 * MM, w: stamp.w - 3 * MM, h: stamp.h - 3 * MM }, mixHex(s.stock, accent, 0.6))
      noteOrnament(ctx, 'stamp', stamp)
      const cx = stamp.x - 10 * MM
      const cy = stamp.y + stamp.h / 2
      ctx.doc.save().circle(cx, cy, 8 * MM).lineWidth(0.6).strokeColor(s.edge).stroke().restore()
      for (const d of [-2.5, 0, 2.5]) line(ctx, cx - 6 * MM, cy + d * MM, cx + 6 * MM, cy + d * MM, s.edge, 0.5)
      noteOrnament(ctx, 'postmark', { x: cx - 8 * MM, y: cy - 8 * MM, w: 16 * MM, h: 16 * MM })
      const first = author.y + author.h + 4 * MM
      for (let i = 0; i < 3; i += 1) {
        const y = first + i * 9 * MM
        if (y < f.y + f.h - 3 * MM) line(ctx, author.x, y, author.x + author.w, y, s.edge, 0.5)
      }
      return
    }
    case 'letters': {
      sheet(ctx, f, s.stock, s.edge, s.shadow)
      for (const third of [1 / 3, 2 / 3]) {
        line(ctx, f.x, f.y + f.h * third, f.x + f.w, f.y + f.h * third, mixHex(s.stock, s.ink, 0.1), 0.6)
      }
      line(ctx, f.x + f.w / 2 - 7 * MM, f.y + 7 * MM, f.x + f.w / 2 + 7 * MM, f.y + 7 * MM, accent, 1)
      return
    }
    case 'cards': {
      sheet(ctx, f, s.stock, s.edge, s.shadow)
      line(ctx, f.x, text.y - 3 * MM, f.x + f.w, text.y - 3 * MM, accent, 1)
      return
    }
    case 'pencil': {
      sheet(ctx, f, s.stock, s.edge, s.shadow)
      line(ctx, text.x - 4 * MM, f.y, text.x - 4 * MM, f.y + f.h, accent, 0.8)
      const len = solo ? 40 * MM : 30 * MM
      const th = 4 * MM
      const px = f.x + f.w - 8 * MM - len
      const py = author.y + 2 * MM
      fillRect(ctx, { x: px, y: py, w: len * 0.12, h: th }, mixHex(accent, '#ffffff', 0.4))
      fillRect(ctx, { x: px + len * 0.12, y: py, w: len * 0.1, h: th }, '#b9b9b9')
      fillRect(ctx, { x: px + len * 0.22, y: py, w: len * 0.55, h: th }, accent)
      ctx.doc.save().moveTo(px + len * 0.77, py).lineTo(px + len * 0.77, py + th).lineTo(px + len * 0.94, py + th / 2).closePath().fill('#e3c9a0').restore()
      ctx.doc.save().moveTo(px + len * 0.9, py + th * 0.3).lineTo(px + len * 0.9, py + th * 0.7).lineTo(px + len * 0.94, py + th / 2).closePath().fill('#444444').restore()
      noteOrnament(ctx, 'pencil', { x: px, y: py, w: len * 0.94, h: th })
      return
    }
    case 'back': {
      sheet(ctx, f, mixHex(s.stock, '#c8a96a', 0.18), s.edge, s.shadow)
      for (const x of [f.x + 6 * MM, f.x + f.w - 22 * MM]) {
        const tape = { x, y: f.y - 2.5 * MM, w: 16 * MM, h: 5 * MM }
        fillRect(ctx, tape, mixHex(s.stock, accent, 0.45))
        noteOrnament(ctx, 'tape', tape)
      }
      line(ctx, text.x, author.y + author.h + 1 * MM, text.x + text.w, author.y + author.h + 1 * MM, s.edge, 0.5)
      return
    }
    case 'columns':
      return
  }
}

const drawPlace = (
  ctx: DrawContext,
  object: GuestbookDrawnObject,
  place: GuestbookPlace,
  message: { readonly text: string; readonly author: string | null },
  solo: boolean,
): void => {
  const { input } = ctx
  const s = stockOf(ctx)
  decorate(ctx, object, place, solo)
  const floor = input.style.minBodySize
  drawText(ctx, message.text, rectOf(ctx, place.text), {
    role: 'body',
    size: body(ctx, solo ? 15 : 12),
    fit: true,
    minSize: floor,
    color: s.ink,
    lineGap: 1,
  })
  if (message.author === null) return
  const authorBox = rectOf(ctx, place.author)
  const name = object === 'postcards' ? message.author : `— ${message.author}`
  const height = drawText(ctx, name, authorBox, {
    role: 'authors',
    size: body(ctx, 9),
    fit: true,
    minSize: floor,
    color: s.dark ? s.ink : input.colours.accentText,
  })
  if (object === 'pencil') {
    const y = authorBox.y + height + 1.5
    line(ctx, authorBox.x, y, authorBox.x + Math.min(authorBox.w, 70 * MM), y, mixHex(s.stock, s.ink, 0.55), 2.2)
  }
}

const drawHeading = (ctx: DrawContext, layout: GuestbookLayout): void => {
  const { input } = ctx
  drawText(ctx, input.texts.guestbook, rectOf(ctx, layout.heading), {
    role: 'title',
    size: 14,
    fit: true,
    minSize: 9,
    color: input.colours.ink,
    align: 'center',
  })
}

/** A `messages` page drawn as the host's chosen object. */
export const drawGuestbookObject = (
  ctx: DrawContext,
  layout: GuestbookLayout,
  first: boolean,
): void => {
  const { input, texts } = ctx
  if (first) drawHeading(ctx, layout)
  if (layout.flow) {
    const area = rectOf(ctx, layout.solo.text)
    rule(ctx, area.x + area.w / 2, area.y - 3 * MM, 60 * MM)
    const paragraphs = texts.messages.flatMap((message) => [
      ...message.text.split('\n').filter((l) => l.trim() !== ''),
      ...(message.author === null ? [] : [`— ${message.author}`]),
    ])
    const names = new Set(texts.messages.flatMap((m) => (m.author === null ? [] : [`— ${m.author}`])))
    drawColumns(ctx, paragraphs, area, {
      role: 'body',
      size: 11.5,
      minSize: input.style.minBodySize,
      color: input.colours.ink,
      columns: 2,
      gutter: 4 * MM,
      rule: input.colours.ink,
      lineGap: 1.5,
      paragraphGap: 5,
      keepWhole: (p) => names.has(p),
      keepWithPrevious: (p) => names.has(p),
    })
    return
  }
  const places = guestbookPlacesFor(layout, texts.messages.length)
  const solo = texts.messages.length <= 1
  texts.messages.forEach((message, i) => {
    const place = places[i]
    if (place !== undefined) drawPlace(ctx, layout.object, place, message, solo)
  })
}
