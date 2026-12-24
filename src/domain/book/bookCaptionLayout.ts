import { isHeroTemplate } from './bookHeroPage'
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
export const PAGE_PT = (210 * 72) / 25.4
/** The strip of paper Riso leaves under a photograph spread over two pages, in mm. */
export const RISO_WIDE_STRIP_MM = 14

/** A slot this wide (half a page) or wider is "large" in every style that tells a large photograph from a small one. */
const LARGE_PT = 0.5 * PAGE_PT

/** The shade across the foot of a bleeding photograph, as a share of the page. */
export const BLEED_BAND = 0.12

/** The share of a cell the proof gives a caption written under a photograph of a grid (`bookGridCaption`): generous, the photograph gives way. */
const UNDER_PROOF_SHARE = 0.5

/** A polaroid's band: the room under the photograph in the white frame of a slot `slotH` points high. */
export const polaroidBand = (slotH: number): number => Math.max(22, 0.14 * slotH)

/** A box in points, from the top left of the slot. */
export interface CaptionBoxPt {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

/**
 * Where the caption goes in a slot of `w` by `h` points, in points: the one place the PDF drawing, the preview and the proof
 * read (`captionLayout` is the same answer in percent). `room` is what the caption takes from the photograph's room
 * (not counting a credit line of its own, which the style adds), `box` the box the caption is written in, or `null`:
 * no caption is printed at this place.
 */
export interface CaptionPlace {
  readonly room: number
  readonly box: CaptionBoxPt | null
  readonly credit: CaptionLayout['credit']
}

export interface SlotGeometry {
  readonly template: TemplateId
  readonly w: number
  readonly h: number
  readonly hero: boolean
}

/** A box on the foot of the slot: for the styles that stack the caption above or below other lines, the box's `y` is the bottom of its room, not where it is drawn (the photograph's own shape moves it). */
const footBox = (g: SlotGeometry, h: number, x = 0, w = g.w): CaptionBoxPt => ({
  x,
  y: g.h - h,
  w,
  h,
})

/** The favourites page writes first names under its photographs, and nothing else of them (`drawFavourites`). */
export const printsNamesOnly = (template: TemplateId): boolean => template === 'favourites'

/** The place of a caption in `style`, for a slot of this geometry, with or without a caption. */
export const captionPlace = (
  style: BookStyle,
  g: SlotGeometry,
  hasCaption: boolean,
): CaptionPlace => {
  const def = BOOK_STYLE_DEFS[style]
  const large = g.w >= LARGE_PT
  const hero = g.hero && large
  const none = (room: number, credit: CaptionLayout['credit']): CaptionPlace => ({
    room,
    box: null,
    credit,
  })

  // Spec 53, P12: on the shade at the foot, bottom right (`heroLayoutOf`, which also places it under a whole one).
  if (isHeroTemplate(g.template)) {
    return {
      room: 0,
      box: hasCaption
        ? { x: g.w - 0.67 * PAGE_PT, y: g.h - 0.18 * PAGE_PT, w: 0.6 * PAGE_PT, h: 0.075 * PAGE_PT }
        : null,
      credit: 'joined',
    }
  }

  // The favourites page and Riso's full page print no caption (their drawings write the label alone).
  if (printsNamesOnly(g.template) || (g.template === 'full' && def.mount === 'duotone'))
    return none(0, null)
  if (g.template === 'wide') {
    // A photograph over a double page: the caption goes on the right-hand page, at a fixed place of the spread.
    const mm = PAGE_PT / 210
    return {
      room: 0,
      box: !hasCaption
        ? null
        : def.mount === 'duotone'
          ? { x: PAGE_PT + 14 * mm, y: 198 * mm, w: 150 * mm, h: 8 * mm }
          : { x: 1.06 * PAGE_PT, y: 0.9 * PAGE_PT, w: 0.88 * PAGE_PT, h: 14 },
      credit: null,
    }
  }
  switch (def.captionStyle) {
    case 'gel': {
      // Noir: the photograph gives way to the caption (2.5 lines of the pen) and a 6 pt gap.
      if (!hasCaption) return none(0, 'pen')
      const h = (large ? 15 : 10) * 2.5
      return { room: h + 6, box: footBox(g, h), credit: 'pen' }
    }
    case 'byline': {
      // Gazette: only the large cells carry a caption, in italic under the byline.
      const byline = 3 + (large ? 14 : 10)
      if (!(hasCaption && large)) return none(byline, 'below')
      return { room: byline + 33, box: footBox(g, 30), credit: 'below' }
    }
    case 'frameNo': {
      // Planche: under the film chip (view number, hour, first name).
      const chip = large ? 15 : 11
      if (!hasCaption) return none(chip + 4, 'below')
      const h = large ? 26 : 16
      return { room: chip + 4 + h + 2, box: footBox(g, h), credit: 'below' }
    }
    case 'stickerNo':
      // Collection: only the main sticker has a caption, 8 pt under its label.
      return hero && hasCaption ? { room: 30, box: footBox(g, 22), credit: null } : none(0, null)
    default:
      break
  }
  if (def.mount === 'duotone') {
    // Riso: the hero photograph carries its caption on a strip of paper under it; smaller ones none.
    return hero && hasCaption ? { room: 30, box: footBox(g, 26), credit: null } : none(0, null)
  }
  if (def.mount === 'polaroid') {
    // The caption sits in the middle four fifths of the band; it takes the photograph's width, less the border.
    const band = polaroidBand(g.h)
    const pad = 0.04 * Math.min(g.w, g.h)
    const h = 0.8 * band
    return {
      room: band,
      box: hasCaption ? { x: pad, y: g.h - 0.9 * band, w: g.w - 2 * pad, h } : null,
      credit: null,
    }
  }
  if (g.template === 'single' || (g.template === 'full' && def.fullTemplate === 'single')) {
    // Under the photograph, centred; the author on a line of his own.
    const h = 0.07 * PAGE_PT
    return hasCaption ? { room: h, box: footBox(g, h), credit: 'below' } : none(0, 'below')
  }
  if (def.fullBleed && g.template === 'full') {
    // A shade across the foot of the photograph, caption and author on one line, standing 10 pt above the foot.
    const band = BLEED_BAND * PAGE_PT
    return {
      room: 0,
      box: hasCaption
        ? { x: 0.06 * PAGE_PT, y: g.h - band + 6, w: g.w - 0.12 * PAGE_PT, h: band - 16 }
        : null,
      credit: 'joined',
    }
  }
  // Pages of several photographs: the words go under the photograph, which gives them their room (`layoutUnderGrid`).
  // This box is what the proof measures in.
  const h = UNDER_PROOF_SHARE * g.h
  return {
    room: 0,
    box: hasCaption ? { x: 0, y: g.h - h, w: g.w, h } : null,
    credit: 'below',
  }
}

/**
 * Spec 53, P9: where the caption under an enlargement of Planche-contact starts: at the photograph's own left edge, not
 * the slot's. It keeps most of the slot's width, so a very narrow photograph cannot squeeze it.
 */
export const frameCaptionSpan = (
  slot: { readonly x: number; readonly w: number },
  photoX: number,
  large: boolean,
): { readonly x: number; readonly w: number } => {
  const w = Math.max(slot.x + slot.w - photoX, (large ? 0.75 : 0.9) * slot.w)
  return { x: slot.x + slot.w - w, w }
}

/** The pen of Album noir under a photograph (spec 53, P9): its size and floor, on a large photograph and a small one. */
export const GEL_PEN = {
  large: { size: 15, floor: 13 },
  small: { size: 13, floor: 10 },
} as const

const pct = (box: CaptionBoxPt, g: { w: number; h: number }): CaptionBox => ({
  x: (box.x / g.w) * 100,
  y: (box.y / g.h) * 100,
  w: (box.w / g.w) * 100,
  h: (box.h / g.h) * 100,
})

/**
 * The place the caption of the photograph in slot `slotIndex` of `template` takes in `style`, with or without a caption. The
 * PDF drawing, the host's preview and the proof read this one function: a slot with no `caption` box prints no caption (a
 * yellow point of the proof), and the photograph shrinks for the room a caption takes only when there is one. The caption
 * box is the one the text is written in (not the whole room under the photograph), so what the proof measures is what is drawn.
 */
export const captionLayout = (
  style: BookStyle,
  template: TemplateId,
  slotIndex: number,
  hasCaption: boolean,
): CaptionLayout => {
  const def = BOOK_STYLE_DEFS[style]
  const slot = slotForStyle(def, template, slotIndex)
  const g: SlotGeometry = {
    template,
    w: (slot.w / 100) * PAGE_PT * BOOK_TEMPLATES[template].span,
    h: (slot.h / 100) * PAGE_PT,
    hero: slot.role === 'hero',
  }
  const place = captionPlace(style, g, hasCaption)
  const roomPct = (place.room / g.h) * 100
  return {
    photo: { x: 0, y: 0, w: 100, h: 100 - roomPct },
    caption: place.box === null ? null : pct(place.box, g),
    credit: place.credit,
  }
}
