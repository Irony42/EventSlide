import { slotForStyle } from './bookSlots'
import type { BookStyle } from './bookOptionsV2'
import { BOOK_STYLE_DEFS } from './bookStyles'
import { BOOK_TEMPLATES, type TemplateId } from './bookTemplates'

/** A box in percent of the slot it is in. */
export interface CaptionBox {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

/**
 * Where a photograph's caption goes (spec 47, 4.3). `credit` says how the author's line goes with it: `joined` on the same
 * line as the caption, `below` on a line of its own under the photograph, `pen` in the gel pen of the Album noir, or `null`
 * when this place shows none.
 */
export interface CaptionLayout {
  /** The photograph, in the room that is left for it. */
  readonly photo: CaptionBox
  /** The caption's box, or `null`: no room for one at this place, in which case a caption is **not printed**. */
  readonly caption: CaptionBox | null
  readonly credit: 'joined' | 'below' | 'pen' | null
}

/** Points of a 210 mm page: the unit the drawing code measures its captions in. */
const PAGE_PT = (210 * 72) / 25.4
/** A slot this wide (half a page) or wider is "large" in every style that tells a large photograph from a small one. */
const LARGE_PT = 0.5 * PAGE_PT

const whole: CaptionBox = { x: 0, y: 0, w: 100, h: 100 }

/** The caption room, `pt` high, taken from the foot of a slot `slotH` points high. */
const withRoom = (
  slotH: number,
  room: number,
  credit: CaptionLayout['credit'],
  captioned: boolean,
): CaptionLayout => {
  const roomPct = (room / slotH) * 100
  return {
    photo: { x: 0, y: 0, w: 100, h: 100 - roomPct },
    caption: captioned ? { x: 0, y: 100 - roomPct, w: 100, h: roomPct } : null,
    credit,
  }
}

/**
 * The place the caption of the photograph in slot `slotIndex` of `template` takes in `style`, with or without a caption. The
 * PDF drawing, the host's preview and the proof read this one function: a slot with no `caption` box prints no caption (a
 * yellow point of the proof), and the photograph shrinks for the room a caption takes only when there is one.
 */
export const captionLayout = (
  style: BookStyle,
  template: TemplateId,
  slotIndex: number,
  hasCaption: boolean,
): CaptionLayout => {
  const def = BOOK_STYLE_DEFS[style]
  const slot = slotForStyle(def, template, slotIndex)
  const span = BOOK_TEMPLATES[template].span
  const slotW = (slot.w / 100) * PAGE_PT * span
  const slotH = (slot.h / 100) * PAGE_PT
  const large = slotW >= LARGE_PT
  const hero = slot.role === 'hero' && large

  switch (def.captionStyle) {
    case 'gel': {
      // Noir: the photograph gives way to the caption (2.5 lines of the pen) and a 6 pt gap.
      const captionH = hasCaption ? (large ? 15 : 10) * 2.5 : 0
      return withRoom(slotH, captionH === 0 ? 0 : captionH + 6, 'pen', hasCaption)
    }
    case 'byline':
      // Gazette: only the large cells carry a caption, in italic under the byline.
      return withRoom(
        slotH,
        3 + (large ? 14 : 10) + (hasCaption && large ? 33 : 0),
        'below',
        hasCaption && large,
      )
    case 'frameNo': {
      // Planche: under the film chip (view number, hour, first name).
      const chip = large ? 15 : 11
      const captionH = hasCaption ? (large ? 26 : 16) : 0
      return withRoom(slotH, chip + 4 + captionH + (captionH > 0 ? 2 : 0), 'below', hasCaption)
    }
    case 'stickerNo':
      // Collection: only the main sticker has a caption.
      return withRoom(slotH, hero && hasCaption ? 30 : 0, null, hero && hasCaption)
    default:
      break
  }
  if (def.mount === 'duotone') {
    // Riso: the hero photograph carries its caption on a strip of paper under it; smaller ones none.
    return withRoom(slotH, hero && hasCaption ? 30 : 0, null, hero && hasCaption)
  }
  if (def.mount === 'polaroid' && template !== 'wide') {
    const band = Math.max(22, 0.14 * slotH)
    return withRoom(slotH, band, null, hasCaption)
  }
  if (template === 'single' || (template === 'full' && def.fullTemplate === 'single')) {
    // Under the photograph, centred; the author on a line of his own.
    return withRoom(slotH, hasCaption ? 0.07 * PAGE_PT : 0, 'below', hasCaption)
  }
  if (def.fullBleed && (template === 'full' || template === 'wide')) {
    // A soft band across the foot of the photograph, caption and author on one line.
    const band = (0.12 * PAGE_PT) / slotH
    return {
      photo: whole,
      caption: hasCaption ? { x: 6, y: 100 - band * 100, w: 88, h: band * 100 } : null,
      credit: 'joined',
    }
  }
  // Pages of several photographs have no room under a photograph: a bar of 15 pt on its foot.
  const bar = (15 / slotH) * 100
  return {
    photo: whole,
    caption: hasCaption ? { x: 0, y: 100 - bar, w: 100, h: bar } : null,
    credit: null,
  }
}
