import { COLLECTION_TOKENS, NOIR_TOKENS, PLANCHE_TOKENS } from '../../../../domain/book/bookStyles'
import { backCoverLayoutOf, frontCoverLayoutOf } from '../../../../domain/book/bookCoverDesign'
import { ROLL_HOLE, rollHoles } from '../../../../domain/book/bookFilm'
import { hostBoxMm } from '../../../../domain/book/bookTextBoxes'
import { pixelsFor, prepareContain } from '../bookImages'
import type { PhotoId } from '../../../../domain/shared/ids'
import { MM, TRIM_PT, body, drawText, noteOrnament, origin, type DrawContext, type Rect } from './context'
import { rule, sheetBox } from './furniture'
import { imageFor, putImage } from './images'
import { drawPaper } from './paper'
import { drawBackPhoto, drawDesignedCover } from './coverDesign'
import { drawCloth, drawCoverMount, giltRule } from './noir'
import { drawPolaroid } from './photos'
import { drawSticker } from './collection'
import { drawMastheadBack, drawMastheadCover } from './gazette'
import { drawDuotoneBack, drawDuotoneCover, inksOf } from './riso'
import { drawCahierCover, drawTypeBigCover } from './typed'

/** The front cover (and the screen book's first page): the cover photograph and the title. */
export const drawFrontCover = async (ctx: DrawContext): Promise<void> => {
  const { doc, input } = ctx
  await drawPaper(ctx)
  const id = input.cover.photoId
  const hasPhoto = id !== null && ctx.has(id)
  const layout = frontCoverLayoutOf(input.style)
  if (layout !== null && hasPhoto) {
    await drawDesignedCover(ctx, layout, id)
    return
  }
  if (input.style.cover === 'typeBig') {
    await drawTypeBigCover(ctx, hasPhoto ? id : null)
    return
  }
  if (input.style.cover === 'cahier') {
    drawCahierCover(ctx)
    return
  }
  if (input.style.cover === 'cloth') {
    await drawClothCover(ctx, hasPhoto ? id : null)
    return
  }
  if (input.style.cover === 'roll') {
    await drawRollCover(ctx, hasPhoto ? id : null)
    return
  }
  if (input.style.cover === 'flatColour') {
    await drawFlatCover(ctx, hasPhoto ? id : null)
    return
  }
  if (input.style.cover === 'masthead') {
    await drawMastheadCover(ctx, hasPhoto ? id : null)
    return
  }
  if (input.style.cover === 'duotone') {
    await drawDuotoneCover(ctx, hasPhoto ? id : null)
    return
  }
  const title = (rect: Rect, color: string, size: number, align: 'left' | 'center' = 'center'): number =>
    drawText(ctx, input.cover.title, rect, { role: 'title', size, fit: true, minSize: 14, color, align })

  if (input.style.cover === 'photoFull' && hasPhoto) {
    // The photograph to the edges, the title large at the bottom left, a soft shade under it
    // (a gradient, not a band).
    const edge = origin(ctx)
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
    // A wider face than the classic ones (a plain cover on any style) wraps an 80-character subtitle: it shrinks, never overflows.
    fit: true,
    minSize: body(ctx, 9),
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
    color: NOIR_TOKENS.soft,
    align: 'center',
  })
}

/**
 * Planche-contact's cover (spec 46, 7.2): the head of a roll of film. Three strips of four frames on black, the cover
 * photograph in the first, the title in pencil, the date under it.
 */
const drawRollCover = async (ctx: DrawContext, id: PhotoId | null): Promise<void> => {
  const { doc, input } = ctx
  const size = TRIM_PT + 2 * origin(ctx)
  doc.rect(0, 0, size, size).fill(PLANCHE_TOKENS.film)
  const mm = (value: number): number => (value / 210) * 100
  for (let row = 0; row < 3; row += 1) {
    const strip = sheetBox(ctx, mm(21), mm(22 + row * 38), mm(168), mm(34))
    doc.save().rect(strip.x, strip.y, strip.w, strip.h).fill(PLANCHE_TOKENS.strip).restore()
    noteOrnament(ctx, 'strip', strip)
    for (const hole of rollHoles()) {
      doc
        .save()
        .roundedRect(strip.x + hole.x * MM, strip.y + hole.y * MM, ROLL_HOLE.w * MM, ROLL_HOLE.h * MM, ROLL_HOLE.radius * MM)
        .fill(PLANCHE_TOKENS.hole)
        .restore()
    }
    for (let column = 0; column < 4; column += 1) {
      const frame = sheetBox(ctx, mm(26 + column * 40), mm(22 + row * 38 + 5), mm(36), mm(24))
      if (row === 0 && column === 0 && id !== null) putImage(ctx, await imageFor(ctx, id, frame, 'cover'), frame)
      else doc.save().rect(frame.x, frame.y, frame.w, frame.h).fill('#2b2b2b').restore()
    }
  }
  drawText(ctx, input.cover.title, sheetBox(ctx, mm(21), mm(142), mm(168), mm(34)), {
    role: 'title',
    size: 36,
    fit: true,
    minSize: 14,
    color: input.colours.accentOnFilm,
    valign: 'middle',
  })
  drawText(ctx, input.cover.subtitle, sheetBox(ctx, mm(21), mm(178), mm(168), mm(14)), {
    role: 'authors',
    size: body(ctx, 12),
    fit: true,
    minSize: body(ctx, 9),
    color: PLANCHE_TOKENS.hole,
  })
}

/**
 * Collection's cover (spec 46, 7.4): flat, in the event's colour, the title huge, a silver edge down the left,
 * the cover photograph as sticker n. 1 (without one, the count of photographs on a yellow pastille instead).
 */
const drawFlatCover = async (ctx: DrawContext, id: PhotoId | null): Promise<void> => {
  const { doc, input } = ctx
  const size = TRIM_PT + 2 * origin(ctx)
  doc.rect(0, 0, size, size).fill(input.colours.accent)
  doc.save().rect(0, 0, origin(ctx) + 7 * MM, size).fill(COLLECTION_TOKENS.silver).restore()
  doc.save().rect(0, origin(ctx) + 186 * MM, size, size).fill(COLLECTION_TOKENS.navy).restore()
  noteOrnament(ctx, 'band', { x: 0, y: origin(ctx) + 186 * MM, w: size, h: size })
  const mm = (value: number): number => (value / 210) * 100
  drawText(ctx, input.cover.title.toUpperCase(), sheetBox(ctx, mm(16), mm(16), mm(id === null ? 160 : 120), mm(60)), {
    role: 'title',
    size: 60,
    fit: true,
    minSize: 20,
    color: input.colours.accentInk,
  })
  if (id !== null) {
    await drawSticker(ctx, id, sheetBox(ctx, mm(78), mm(84), mm(112), mm(92)), { caption: null, author: input.cover.photoAuthor ?? null, mission: null, time: input.cover.photoTime ?? null, hearts: 0 }, true)
  } else {
    const number = sheetBox(ctx, mm(110), mm(82), mm(80), mm(40))
    const at: Rect = { x: number.x, y: number.y, w: number.w, h: number.h }
    doc.save().roundedRect(at.x, at.y, at.w, at.h, at.h / 2).fill(COLLECTION_TOKENS.yellow).restore()
    noteOrnament(ctx, 'pastille', at)
    drawText(ctx, String(input.plan.counts.photos), { x: at.x + 6, y: at.y + (at.h - 60) / 2, w: at.w - 12, h: 64 }, {
      role: 'title',
      size: 56,
      color: COLLECTION_TOKENS.navy,
      align: 'center',
      noBreak: true,
      minSize: 20,
    })
  }
  drawText(ctx, input.cover.subtitle, sheetBox(ctx, mm(16), mm(188), mm(178), mm(10)), {
    role: 'authors',
    size: body(ctx, 11),
    fit: true,
    minSize: body(ctx, 9),
    color: '#ffffff',
  })
}

/** The back cover of the printer version: the title, the date, the mention. */
export const drawBackCover = async (ctx: DrawContext): Promise<void> => {
  const { input } = ctx
  await drawPaper(ctx)
  // Spec 53, P11: the back carries a photograph on the style's own cover.
  const photoId = input.cover.backPhotoId ?? null
  const photo = photoId !== null && ctx.has(photoId) ? photoId : null
  const layout = photo === null ? null : backCoverLayoutOf(input.style)
  if (input.style.cover === 'masthead') {
    drawMastheadBack(ctx, layout?.aside ?? null)
    if (layout !== null && photo !== null) await drawBackPhoto(ctx, layout, photo)
    return
  }
  if (input.style.cover === 'duotone') {
    await drawDuotoneBack(ctx, layout?.aside ?? null)
    if (layout !== null && photo !== null) await drawBackPhoto(ctx, layout, photo)
    return
  }
  const cloth = input.style.cover === 'cloth'
  const roll = input.style.cover === 'roll'
  const flat = input.style.cover === 'flatColour'
  if (cloth) await drawCloth(ctx)
  if (roll || flat) {
    const size = TRIM_PT + 2 * origin(ctx)
    ctx.doc.rect(0, 0, size, size).fill(roll ? PLANCHE_TOKENS.film : input.colours.accent)
  }
  const ink = roll ? PLANCHE_TOKENS.hole : flat ? input.colours.accentInk : cloth ? NOIR_TOKENS.soft : input.colours.ink
  if (layout !== null && photo !== null) await drawBackPhoto(ctx, layout, photo)
  const titleAt = layout?.title ?? { x: 15, y: 36, w: 70, h: 14 }
  const box = sheetBox(ctx, titleAt.x, titleAt.y, titleAt.w, titleAt.h)
  const used = drawText(ctx, input.cover.title, box, {
    role: 'title',
    size: 22,
    fit: true,
    minSize: 12,
    color: cloth ? NOIR_TOKENS.gilt : roll ? input.colours.accentOnFilm : ink,
    align: 'center',
  })
  if (cloth) giltRule(ctx, box.x + box.w / 2, box.y + used + 8, box.w * 0.2)
  else rule(ctx, box.x + box.w / 2, box.y + used + 8, box.w * 0.2)
  // Under a photograph the date keeps two lines: the logo and the host's words start below.
  drawText(ctx, input.cover.subtitle, { ...box, y: box.y + used + 18, h: layout === null ? 46 : 24 }, {
    role: 'body',
    size: body(ctx, 10),
    fit: true,
    minSize: 9,
    color: ink,
    align: 'center',
  })
  const back = input.host?.back ?? null
  if (back !== null) {
    const room = hostBoxMm(input.style.id, 'back')
    drawText(ctx, back, sheetBox(ctx, (room.x / 210) * 100, (room.y / 210) * 100, (room.w / 210) * 100, (room.h / 210) * 100), {
      role: 'body',
      size: 10,
      fit: true,
      minSize: Math.max(7, input.style.minBodySize),
      color: ink,
      align: 'center',
    })
  }
  if (input.logo !== null) {
    const slot = sheetBox(ctx, 42, 62, 16, 12)
    putImage(ctx, await prepareContain(input.logo, pixelsFor(slot.w / MM, 150), pixelsFor(slot.h / MM, 150), 85), slot)
  }
  drawText(ctx, input.texts.createdWith, sheetBox(ctx, 25, 86, 50, 4), {
    role: 'authors',
    size: body(ctx, 8),
    color: ink,
    align: 'center',
    opacity: 0.6,
  })
}

// ------------------------------------------------------------------- spine --

/** The colours of a spine: the ground the back cover stands on, and the ink of the title written on it. */
const spineColours = (ctx: DrawContext): { readonly ground: string; readonly ink: string } => {
  const { input } = ctx
  switch (input.style.cover) {
    case 'cloth':
      return { ground: NOIR_TOKENS.cloth, ink: NOIR_TOKENS.gilt }
    case 'roll':
      return { ground: PLANCHE_TOKENS.film, ink: input.colours.accentOnFilm }
    case 'flatColour':
      return { ground: input.colours.accent, ink: input.colours.accentInk }
    case 'duotone':
      // The back cover is the blue ink from edge to edge, the title in the paper's colour.
      return { ground: inksOf(ctx).blue, ink: input.colours.paper }
    default:
      return { ground: input.colours.paper, ink: input.colours.ink }
  }
}

/**
 * The spine of a cover drawn as one sheet (spec 48, A5): painted in the back cover's ground over the whole height (bleed
 * included), and carrying the title **from top to bottom** (European use) when it is wide enough to read (`titleToo`).
 * `left` is where the spine starts on the sheet, `width` its thickness, both in points. The covers' own grounds are drawn
 * clipped to their faces, so the spine is a plain strip: a texture (cloth) is not carried over it.
 */
export const drawSpine = (
  ctx: DrawContext,
  spine: { readonly left: number; readonly width: number; readonly height: number },
  titleToo: boolean,
): void => {
  const { doc, input } = ctx
  const colours = spineColours(ctx)
  // Half a point wider on each side: the faces are drawn over it, so no hairline of paper shows at a fold when a viewer antialiases.
  const strip: Rect = { x: spine.left - 0.5, y: 0, w: spine.width + 1, h: spine.height }
  doc.save().rect(strip.x, strip.y, strip.w, strip.h).fill(colours.ground).restore()
  noteOrnament(ctx, 'spine', strip)
  if (!titleToo) return
  const cx = spine.left + spine.width / 2
  const cy = spine.height / 2
  // The text runs along the spine, 10 mm short of each cut edge and 1 mm from the edges of the strip.
  const length = TRIM_PT - 20 * MM
  const thickness = spine.width - 2 * MM
  doc.save()
  // A clockwise quarter turn: the line reads downwards, the tops of the letters facing the front cover.
  doc.rotate(90, { origin: [cx, cy] })
  drawText(ctx, input.cover.title, { x: cx - length / 2, y: cy - thickness / 2, w: length, h: thickness }, {
    role: 'title',
    size: Math.min(16, thickness * 0.62),
    minSize: 5,
    noBreak: true,
    color: colours.ink,
    align: 'center',
    valign: 'middle',
  })
  doc.restore()
}
