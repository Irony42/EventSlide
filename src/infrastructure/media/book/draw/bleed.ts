import type { PlanPage } from '../../../../domain/book/bookPlan'
import { heroLayoutOf } from '../../../../domain/book/bookHeroPage'
import { BOOK_TEMPLATES } from '../../../../domain/book/bookTemplates'
import { TRIM_PT, body, drawText, noteOrnament, origin, toRect, type DrawContext, type Rect } from './context'
import { imageBox, imageFor, sharedImage } from './images'

/** Where the shade under the words starts, as a share of the page. */
const SHADE_TOP = 0.7

/**
 * Spec 53, P12: a whole page (`bleedPage`) or one face of the double page (`bleedSpread`). The photograph runs to the cut
 * with its words on a shade, or, when it would lose too much, it is shown whole on the paper with them under it
 * (`heroLayoutOf`, which the preview reads too). No page number (`hasFolio`).
 */
export const drawHeroPage = async (
  ctx: DrawContext,
  page: PlanPage,
  half: 'left' | 'right' | undefined,
): Promise<void> => {
  const { doc, input, texts } = ctx
  const id = page.slots[0]!.photoId
  const span = BOOK_TEMPLATES[page.template].span
  const caption = texts.captions[0] ?? null
  // Spec 53, P18: a name the opening credits is not written twice.
  const author = texts.creditMoved === true ? null : (texts.authors[0] ?? null)
  const hasWords = caption !== null || author !== null
  // Every caller gives the size; without one the photograph is taken to have the page's own shape.
  const shape = texts.heroPhoto ?? { width: span, height: 1 }
  const layout = heroLayoutOf(page.template, shape, hasWords)
  // The right-hand face of a double page shows what is past the gutter.
  const shift = half === 'right' ? TRIM_PT : 0
  const onFace = (box: { x: number; y: number; w: number; h: number }): Rect | null => {
    const rect = toRect(ctx, box, span)
    const x = rect.x - shift
    return x >= 0 && x < TRIM_PT ? { ...rect, x } : null
  }
  const size = TRIM_PT + 2 * origin(ctx)

  if (!layout.contain) {
    const whole: Rect = { x: 0, y: 0, w: span * TRIM_PT + 2 * origin(ctx), h: size }
    const image = await imageFor(ctx, id, whole, 'cover')
    doc.save()
    doc.rect(0, 0, size, size).clip()
    // One photograph on two faces is opened once in the document.
    doc.image(sharedImage(doc, 'hero:' + id + ':' + span, image.jpeg) as never, -shift, 0, {
      width: whole.w,
      height: whole.h,
    })
    doc.restore()
    noteOrnament(ctx, 'bleed', { x: origin(ctx), y: origin(ctx), w: TRIM_PT, h: TRIM_PT })
    if (hasWords) {
      const top = origin(ctx) + SHADE_TOP * TRIM_PT
      const shade = doc.linearGradient(0, top, 0, size)
      shade.stop(0, '#000000', 0).stop(1, '#000000', 0.7)
      doc.save().rect(0, top, size, size - top).fill(shade).restore()
    }
  } else {
    const target = onFace(layout.photo)
    // A double page shown whole keeps to its right-hand face, never across the fold.
    if (target !== null) {
      const image = await imageFor(ctx, id, target, 'contain', target.w / target.h)
      const shown = imageBox(image, target)
      doc.image(image.jpeg, shown.x, shown.y, { width: shown.w, height: shown.h })
      noteOrnament(ctx, 'print', shown)
    }
  }

  const over = !layout.contain
  const align = over ? 'right' : 'center'
  const captionBox = onFace(layout.caption)
  if (caption !== null && captionBox !== null) {
    drawText(ctx, caption, captionBox, {
      role: 'body',
      size: over ? 14 : 11,
      fit: true,
      minSize: over ? 8 : 7,
      color: over ? '#ffffff' : input.colours.ink,
      align,
      valign: 'bottom',
    })
  }
  const authorBox = onFace(layout.author)
  if (author !== null && authorBox !== null) {
    drawText(ctx, author, authorBox, {
      role: 'authors',
      size: body(ctx, 9),
      fit: true,
      minSize: 7,
      color: over ? '#ffffff' : input.colours.accentText,
      align,
      valign: 'bottom',
    })
  }
}
