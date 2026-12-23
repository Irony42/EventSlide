import type { FrontCoverLayout } from '../../../../domain/book/bookCoverDesign'
import { NOIR_TOKENS, PLANCHE_TOKENS } from '../../../../domain/book/bookStyles'
import type { PhotoId } from '../../../../domain/shared/ids'
import { MM, body, drawText, toRect, type DrawContext } from './context'
import { rule } from './furniture'
import { imageFor, putImage } from './images'
import { drawCoverMount, giltRule } from './noir'

/** Spec 53, P11: the front covers that changed. The geometry is the domain's. */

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

export const drawDesignedCover = async (
  ctx: DrawContext,
  layout: FrontCoverLayout,
  id: PhotoId,
): Promise<void> => {
  if (layout.photo !== null) {
    const frame = toRect(ctx, layout.photo)
    if (layout.kind === 'noir') await drawCoverMount(ctx, id, frame, 7.5 * MM)
    else putImage(ctx, await imageFor(ctx, id, frame, 'cover'), frame)
  }
  drawTitleBlock(ctx, layout)
}

