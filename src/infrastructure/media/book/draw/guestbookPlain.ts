import type { PageTexts } from '../../../../application/ports/bookRenderer'
import { plainMeasureOf } from '../../../../application/usecases/book/bookPlainMeasure'
import {
  layoutPlainMessages,
  sharedFirstLine,
  layoutPlainQuote,
  type GuestbookPlainLayout,
  type PlainItem,
  type PlainPhoto,
  type PlainText,
} from '../../../../domain/book/bookGuestbookPlain'
import { folioSideOf } from '../../../../domain/book/bookFolio'
import type { PlanPage } from '../../../../domain/book/bookPlan'
import { mixHex } from '../../../../domain/book/bookRiso'
import { createPdfkitTextMeasurer } from '../bookTextMeasurer'
import { MM, drawText, noteOrnament, toRect, type DrawContext } from './context'
import { imageFor, putImage } from './images'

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

const drawGuestPhoto = async (ctx: DrawContext, photo: PlainPhoto): Promise<void> => {
  const id = ctx.texts.messagePhoto?.photoId
  if (id === undefined || !ctx.has(id)) return
  const { doc } = ctx
  const rect = toRect(ctx, photo.image)
  const image = await imageFor(ctx, id, rect, 'contain')
  doc.save()
  if (photo.print !== null) {
    const frame = toRect(ctx, photo.print.frame)
    doc.rotate(photo.print.tilt, { origin: [frame.x + frame.w / 2, frame.y + frame.h / 2] })
    drawNote(ctx, photo.print)
  }
  putImage(ctx, image, rect)
  noteOrnament(ctx, 'photo', rect)
  doc.restore()
  write(ctx, photo.captionText, photo.caption, 'body', ctx.input.colours.ink, 'left')
}

const drawLayout = async (
  ctx: DrawContext,
  layout: GuestbookPlainLayout,
  heading: string | null,
): Promise<void> => {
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
  if (layout.photo !== null) await drawGuestPhoto(ctx, layout.photo)
}

const layoutOfMessages = (ctx: DrawContext, texts: PageTexts, first: boolean): GuestbookPlainLayout => {
  const guest = texts.messagePhoto
  const wish = guest == null ? null : { aspect: guest.width / guest.height, caption: guest.caption }
  return layoutPlainMessages(
    ctx.input.style.id,
    texts.messages,
    first ? ctx.input.texts.guestbook : null,
    measureFor(ctx),
    wish,
  )
}

/** The page's layout, its first line shared with the page of messages it faces (its number says on which side). */
const facedLayout = async (
  ctx: DrawContext,
  page: PlanPage,
  number: number | undefined,
  first: boolean,
): Promise<GuestbookPlainLayout> => {
  const own = layoutOfMessages(ctx, ctx.texts, first)
  if (number === undefined) return own
  const pages = ctx.input.plan.pages
  const at = pages.findIndex((other) => other.messageIds?.[0] === page.messageIds?.[0])
  const onLeft = folioSideOf(number) === 'left'
  const facing = pages[at + (onLeft ? 1 : -1)]
  if (at < 0 || facing?.template !== 'messages') return own
  const firstFacing = facing === pages.find((other) => other.template === 'messages')
  const other = layoutOfMessages(ctx, await ctx.input.pageTexts(facing), firstFacing)
  return onLeft ? sharedFirstLine(own, other)[0] : sharedFirstLine(other, own)[1]
}

export const drawPlainMessages = async (
  ctx: DrawContext,
  page: PlanPage,
  number: number | undefined,
  first: boolean,
): Promise<void> => {
  await drawLayout(
    ctx,
    await facedLayout(ctx, page, number, first),
    first ? ctx.input.texts.guestbook : null,
  )
}

export const drawPlainQuote = async (ctx: DrawContext): Promise<void> => {
  const message = ctx.texts.messages[0]
  if (message === undefined) return
  await drawLayout(ctx, layoutPlainQuote(ctx.input.style.id, message, measureFor(ctx)), null)
}
