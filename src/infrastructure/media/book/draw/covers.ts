import { NOIR_TOKENS } from '../../../../domain/book/bookStyles'
import { pixelsFor, prepareContain } from '../bookImages'
import type { PhotoId } from '../../../../domain/shared/ids'
import { MM, TRIM_PT, body, drawText, origin, type DrawContext, type Rect } from './context'
import { rule, sheetBox } from './furniture'
import { imageFor, putImage } from './images'
import { drawPaper } from './paper'
import { drawCloth, drawCoverMount, giltRule } from './noir'
import { drawPolaroid } from './photos'

/** The front cover (and the screen book's first page): the cover photograph and the title. */
export const drawFrontCover = async (ctx: DrawContext): Promise<void> => {
  const { doc, input, mode } = ctx
  await drawPaper(ctx)
  const id = input.cover.photoId
  const hasPhoto = id !== null && ctx.bytes.has(id)
  if (input.style.cover === 'cloth') {
    await drawClothCover(ctx, hasPhoto ? id : null)
    return
  }
  const title = (rect: Rect, color: string, size: number, align: 'left' | 'center' = 'center'): number =>
    drawText(ctx, input.cover.title, rect, { role: 'title', size, fit: true, minSize: 14, color, align })

  if (input.style.cover === 'photoFull' && hasPhoto) {
    // The photograph to the edges, the title large at the bottom left, a soft shade under it
    // (a gradient, not a band).
    const edge = origin(mode)
    const sheet = TRIM_PT + 2 * edge
    const full: Rect = { x: 0, y: 0, w: sheet, h: sheet }
    putImage(ctx, await imageFor(ctx, id, full, 'cover'), full)
    const shade = doc.linearGradient(0, sheet * 0.45, 0, sheet)
    shade.stop(0, '#000000', 0).stop(1, '#000000', 0.72)
    doc.save().rect(0, sheet * 0.45, sheet, sheet * 0.55).fill(shade).restore()
    const box = sheetBox(ctx, 8, 66, 84, 22)
    const used = drawText(ctx, input.cover.title, { ...box, y: box.y + 14 }, {
      role: 'title',
      size: 60,
      fit: true,
      minSize: 24,
      color: '#ffffff',
      align: 'left',
    })
    drawText(ctx, input.cover.subtitle, { ...box, y: box.y + 14 + used + 10, h: 30 }, {
      role: 'authors',
      kicker: true,
      size: body(ctx, 9),
      color: '#ffffff',
      opacity: 0.9,
    })
    return
  }
  const photoBox = sheetBox(ctx, 14, 10, 72, 56)
  if (hasPhoto) {
    if (input.style.mount === 'polaroid') {
      await drawPolaroid(ctx, id, sheetBox(ctx, 17, 8, 66, 62), {
        caption: null,
        author: null,
        mission: null,
        hearts: 0,
      })
    } else {
      putImage(ctx, await imageFor(ctx, id, photoBox, 'cover'), photoBox)
    }
  }
  const box = sheetBox(ctx, 12, hasPhoto ? 72 : 36, 76, 14)
  const used = title(box, input.colours.ink, 32)
  rule(ctx, box.x + box.w / 2, box.y + used + 8, box.w * 0.2)
  drawText(ctx, input.cover.subtitle, { ...box, y: box.y + used + 18, h: 24 }, {
    role: 'body',
    size: body(ctx, 12),
    color: input.colours.ink,
    align: 'center',
  })
}

/**
 * Album noir's cover (spec 46, 7.1): black cloth, the cover photograph small on its four corners (or the
 * empty corners without one), the title in flat gilt, the date or the host's line beneath.
 */
const drawClothCover = async (ctx: DrawContext, id: PhotoId | null): Promise<void> => {
  const { input } = ctx
  await drawCloth(ctx)
  const mm = (value: number): number => (value / 210) * 100
  const photoFrame = id === null ? sheetBox(ctx, mm(38), mm(46), mm(134), mm(100)) : sheetBox(ctx, mm(60), mm(40), mm(90), mm(60))
  await drawCoverMount(ctx, id, photoFrame, id === null ? 12 * MM : 7.5 * MM)
  const titleBox = id === null ? sheetBox(ctx, mm(52), mm(56), mm(106), mm(80)) : sheetBox(ctx, mm(20), mm(104), mm(170), mm(36))
  drawText(ctx, input.cover.title, titleBox, {
    role: 'title',
    size: 40,
    fit: true,
    minSize: 14,
    color: NOIR_TOKENS.gilt,
    align: 'center',
    valign: 'middle',
  })
  const lineY = id === null ? 160 : 146
  const centre = sheetBox(ctx, 50, mm(lineY), 0, 0)
  giltRule(ctx, centre.x, centre.y, 40 * MM)
  drawText(ctx, input.cover.subtitle, sheetBox(ctx, mm(20), mm(lineY + 7), mm(170), mm(20)), {
    role: 'authors',
    size: 13,
    minSize: 10,
    fit: true,
    color: input.colours.ink,
    align: 'center',
  })
}

/** The back cover of the printer version: the title, the date, the mention. */
export const drawBackCover = async (ctx: DrawContext): Promise<void> => {
  const { input } = ctx
  await drawPaper(ctx)
  const cloth = input.style.cover === 'cloth'
  if (cloth) await drawCloth(ctx)
  const box = sheetBox(ctx, 15, 36, 70, 14)
  const used = drawText(ctx, input.cover.title, box, {
    role: 'title',
    size: 22,
    fit: true,
    minSize: 12,
    color: cloth ? NOIR_TOKENS.gilt : input.colours.ink,
    align: 'center',
  })
  if (cloth) giltRule(ctx, box.x + box.w / 2, box.y + used + 8, box.w * 0.2)
  else rule(ctx, box.x + box.w / 2, box.y + used + 8, box.w * 0.2)
  drawText(ctx, input.cover.subtitle, { ...box, y: box.y + used + 18, h: 46 }, {
    role: 'body',
    size: body(ctx, 10),
    fit: true,
    minSize: 9,
    color: input.colours.ink,
    align: 'center',
  })
  if (input.logo !== null) {
    const slot = sheetBox(ctx, 42, 62, 16, 12)
    putImage(ctx, await prepareContain(input.logo, pixelsFor(slot.w / MM, 150), pixelsFor(slot.h / MM, 150), 85), slot)
  }
  drawText(ctx, input.texts.createdWith, sheetBox(ctx, 25, 86, 50, 4), {
    role: 'authors',
    size: body(ctx, 8),
    color: input.colours.ink,
    align: 'center',
    opacity: 0.6,
  })
}
