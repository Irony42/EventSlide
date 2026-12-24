import type { BackCoverLayout, FrontCoverLayout } from '../../../../domain/book/bookCoverDesign'
import { NOIR_TOKENS, PLANCHE_TOKENS } from '../../../../domain/book/bookStyles'
import type { PhotoId } from '../../../../domain/shared/ids'
import { MM, TRIM_PT, body, drawText, noteOrnament, origin, toRect, type DrawContext, type Rect } from './context'
import { rule } from './furniture'
import { imageFor, putImage } from './images'
import { drawCoverMount, giltRule } from './noir'
import { drawPolaroid } from './photos'
import { drawPencil } from './planche'
import { putDuotone } from './riso'

/** Spec 53, P11: the front covers that changed, and the photograph of the back cover. The geometry is the domain's. */

/** Title, rule and date, one under the other from the top of the title's box: a long title pushes the date down. */
const drawTitleBlock = (ctx: DrawContext, layout: FrontCoverLayout): void => {
  const { input } = ctx
  const box = toRect(ctx, layout.title)
  const { kind } = layout
  const align = kind === 'planche' ? ('left' as const) : ('center' as const)
  const used = drawText(ctx, input.cover.title, box, {
    role: 'title',
    size: layout.titleSize,
    fit: true,
    minSize: layout.titleMin,
    color: kind === 'noir' ? NOIR_TOKENS.gilt : kind === 'planche' ? input.colours.accentOnFilm : input.colours.ink,
    align,
  })
  const centre = box.x + box.w / 2
  if (kind === 'classic') rule(ctx, centre, box.y + used + 10, box.w * 0.2)
  if (kind === 'noir') giltRule(ctx, centre, box.y + used + 10, 40 * MM)
  const gap = kind === 'planche' ? 8 : 20
  drawText(ctx, input.cover.subtitle, { x: box.x, y: box.y + used + gap, w: box.w, h: 42 }, {
    role: kind === 'classic' ? 'body' : 'authors',
    size: layout.subtitleSize,
    fit: true,
    minSize: body(ctx, layout.subtitleMin),
    color: kind === 'noir' ? NOIR_TOKENS.soft : kind === 'planche' ? PLANCHE_TOKENS.hole : input.colours.ink,
    align,
  })
}

/** The film edge to edge: three strips with their sprocket holes, twelve frames, the cover photograph circled in pencil. */
const drawRoll = async (ctx: DrawContext, layout: FrontCoverLayout): Promise<void> => {
  const { doc, input } = ctx
  const sheet = TRIM_PT + 2 * origin(ctx)
  const strips = layout.strips.map((strip) => ({ ...toRect(ctx, strip), x: 0, w: sheet }))
  for (const strip of strips) {
    doc.save().rect(strip.x, strip.y, strip.w, strip.h).fill(PLANCHE_TOKENS.strip).restore()
    noteOrnament(ctx, 'strip', strip)
    for (const y of [strip.y + 1.7 * MM, strip.y + strip.h - 3.7 * MM]) {
      for (let x = 1.6 * MM; x < sheet; x += 5.46 * MM) {
        doc.save().roundedRect(x, y, 2.73 * MM, 2 * MM, 0.4 * MM).fill(PLANCHE_TOKENS.hole).restore()
      }
    }
  }
  const roll = input.cover.roll ?? []
  let circled: { readonly id: PhotoId; readonly frame: Rect } | null = null
  for (const [index, box] of layout.frames.entries()) {
    const frame = toRect(ctx, box)
    const id = roll[index]
    if (id === undefined || !ctx.has(id)) {
      doc.save().rect(frame.x, frame.y, frame.w, frame.h).fill('#2b2b2b').restore()
      continue
    }
    putImage(ctx, await imageFor(ctx, id, frame, 'cover'), frame)
    if (id === input.cover.photoId) circled = { id, frame }
  }
  if (circled === null) return
  const { id, frame } = circled
  const around = { x: frame.x - 2 * MM, y: frame.y - 3 * MM, w: frame.w + 4 * MM, h: frame.h + 6 * MM }
  drawPencil(ctx, id, around, { color: input.colours.accentOnFilm, width: 2.2 })
}

export const drawDesignedCover = async (
  ctx: DrawContext,
  layout: FrontCoverLayout,
  id: PhotoId,
): Promise<void> => {
  const size = TRIM_PT + 2 * origin(ctx)
  if (layout.kind === 'planche') {
    ctx.doc.rect(0, 0, size, size).fill(PLANCHE_TOKENS.film)
    await drawRoll(ctx, layout)
  } else if (layout.photo !== null) {
    const frame = toRect(ctx, layout.photo)
    if (layout.kind === 'noir') await drawCoverMount(ctx, id, frame, 7.5 * MM)
    else putImage(ctx, await imageFor(ctx, id, frame, 'cover'), frame)
  }
  drawTitleBlock(ctx, layout)
}

/** The back cover's photograph, mounted the way the style mounts its photographs. */
export const drawBackPhoto = async (ctx: DrawContext, layout: BackCoverLayout, id: PhotoId): Promise<void> => {
  const { input } = ctx
  const frame = toRect(ctx, layout.photo)
  if (input.style.mount === 'corners') {
    await drawCoverMount(ctx, id, frame, 7.5 * MM)
    return
  }
  if (input.style.mount === 'polaroid') {
    await drawPolaroid(ctx, id, frame, { caption: null, author: null, mission: null, hearts: 0 })
    return
  }
  if (input.style.mount === 'duotone') {
    // The back is the blue ink from edge to edge: the photograph is printed on a slip of paper, like the logo.
    const edge = 2 * MM
    ctx.doc.rect(frame.x - edge, frame.y - edge, frame.w + 2 * edge, frame.h + 2 * edge).fill(input.colours.paper)
    await putDuotone(ctx, id, frame, 'cover', null)
  } else putImage(ctx, await imageFor(ctx, id, frame, 'cover'), frame)
  noteOrnament(ctx, 'photo', frame)
}
