import { plainMeasureOf } from '../../../../application/usecases/book/bookPlainMeasure'
import {
  layoutPlainMessages,
  layoutPlainQuote,
  type GuestbookPlainLayout,
  type PlainItem,
  type PlainText,
} from '../../../../domain/book/bookGuestbookPlain'
import { mixHex } from '../../../../domain/book/bookRiso'
import { createPdfkitTextMeasurer } from '../bookTextMeasurer'
import { MM, drawText, noteOrnament, toRect, type DrawContext } from './context'

/** Spec 53, P7: the plain guest book, drawn where `bookGuestbookPlain.ts` puts it (the web preview reads the same layout). */

/** The paper of a Souvenir note: the web preview reads the same colour in its stylesheet. */
const NOTE_PAPER = '#fffdf6'

let measurer: ReturnType<typeof createPdfkitTextMeasurer> | undefined
const measureFor = (ctx: DrawContext) => {
  measurer ??= createPdfkitTextMeasurer()
  return plainMeasureOf(measurer, ctx.input.style.id)
}

const write = (
  ctx: DrawContext,
  value: string,
  spec: PlainText,
  role: 'title' | 'body' | 'authors',
  color: string,
  align: GuestbookPlainLayout['align'],
): void => {
  drawText(ctx, value, toRect(ctx, spec.box), { role, size: spec.size, color, align })
}

const drawNote = (ctx: DrawContext, note: NonNullable<PlainItem['note']>): void => {
  const { doc } = ctx
  const frame = toRect(ctx, note.frame)
  const tape = toRect(ctx, note.tape)
  doc.save()
  doc.rect(frame.x + 0.8 * MM, frame.y + 1.2 * MM, frame.w, frame.h)
  doc.fill(mixHex(ctx.input.colours.paper, '#000000', 0.14))
  doc.rect(frame.x, frame.y, frame.w, frame.h).fill(NOTE_PAPER)
  doc.rect(tape.x, tape.y, tape.w, tape.h).fill(mixHex(NOTE_PAPER, ctx.input.colours.accent, 0.5))
  doc.restore()
  noteOrnament(ctx, 'note', frame)
  noteOrnament(ctx, 'tape', tape)
}

const drawLayout = (
  ctx: DrawContext,
  layout: GuestbookPlainLayout,
  heading: string | null,
): void => {
  const { input, texts, doc } = ctx
  const { colours } = input
  if (layout.heading !== null && heading !== null)
    write(ctx, heading, layout.heading, 'title', colours.ink, 'left')
  if (layout.mark !== null)
    write(ctx, '“', layout.mark, 'title', colours.accentText, layout.align)
  layout.items.forEach((item, i) => {
    const message = texts.messages[i]!
    doc.save()
    if (item.note !== null) {
      const frame = toRect(ctx, item.note.frame)
      doc.rotate(item.note.tilt, { origin: [frame.x + frame.w / 2, frame.y + frame.h / 2] })
      drawNote(ctx, item.note)
    }
    write(ctx, message.text, item.text, 'body', colours.ink, layout.align)
    if (item.author !== null && message.author !== null)
      write(ctx, message.author, item.author, 'authors', colours.accentText, layout.align)
    doc.restore()
  })
}

export const drawPlainMessages = (ctx: DrawContext, first: boolean): void => {
  const heading = first ? ctx.input.texts.guestbook : null
  drawLayout(
    ctx,
    layoutPlainMessages(ctx.input.style.id, ctx.texts.messages, heading, measureFor(ctx)),
    heading,
  )
}

export const drawPlainQuote = (ctx: DrawContext): void => {
  const message = ctx.texts.messages[0]
  if (message === undefined) return
  drawLayout(ctx, layoutPlainQuote(ctx.input.style.id, message, measureFor(ctx)), null)
}
