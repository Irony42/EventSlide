/**
 * The few measures of the book that are arithmetic rather than layout, in the PDF's own unit: points
 * on a square page of 210 mm. They mirror `drawBook.ts` (the polaroid frame and the tilt) and
 * `bookStyles.ts` (the hash of the tilt); `bookGeometry.test.ts` and the server's `bookStyles` /
 * `polaroidFrame` tests pin the same vectors, so a change on one side fails on the other.
 */

/** A page of the book, in points (210 mm). */
export const TRIM_PT = (210 * 72) / 25.4

/** Where a photograph's caption goes, in points of its slot: what the server's `captionLayout` says (spec 47, 4.3). */
export interface SlotCaption {
  readonly room: number
  readonly box: Box | null
  readonly credit: 'joined' | 'below' | 'pen' | null
}

/** A slot whose photograph has no caption to place (a cover's): no room taken, no box. */
export const NO_SLOT_CAPTION: SlotCaption = { room: 0, box: null, credit: null }

export interface Box {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

/** The tilt of a polaroid, -4 to +4 degrees, from a hash of the photograph's id (FNV-1a). */
export const polaroidRotation = (photoId: string): number => {
  let hash = 0x811c9dc5
  for (let i = 0; i < photoId.length; i += 1) {
    hash ^= photoId.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return (hash % 801) / 100 - 4
}

/** The part of `outer` a photograph of this aspect (width over height) fills when contained whole. */
export const containBox = (outer: Box, aspect: number): Box => {
  const scale = Math.min(outer.w, outer.h * aspect)
  const w = scale
  const h = scale / aspect
  return { x: outer.x + (outer.w - w) / 2, y: outer.y + (outer.h - h) / 2, w, h }
}

/** Where a slot's photograph is really drawn: the slot, or the part of it a contained photograph fills. */
export const drawnBox = (
  slot: Box & { readonly contain?: boolean; readonly focal?: Aim | null },
  photo: { readonly width: number; readonly height: number },
): Box =>
  slot.contain === true ? containBox(slot, framedAspect(photo, slot.w / slot.h, slot.focal)) : slot

export interface PolaroidFrame {
  /** The white frame, in percent of the page. */
  readonly frame: Box
  /** The photograph inside it, in percent of the page. */
  readonly photo: Box
  /** The caption band under the photograph, in points. */
  readonly bandPt: number
  /** The border of the frame, in percent of the page. */
  readonly padPct: number
}

const pct = (box: Box): Box => ({
  x: (box.x / TRIM_PT) * 100,
  y: (box.y / TRIM_PT) * 100,
  w: (box.w / TRIM_PT) * 100,
  h: (box.h / TRIM_PT) * 100,
})

/**
 * The frame that hugs a photograph of this aspect inside a slot (percent of the page): the border is
 * the same on three sides, the band is under the photograph, and the whole is centred in the slot.
 */
export const polaroidFrame = (
  slot: Box,
  aspect: number,
  degrees = 0,
  nameRoom = 0,
): PolaroidFrame => {
  const flat = flatFrame(slot, aspect, 0, nameRoom)
  if (degrees === 0) return flat
  const cut = slot.h - tiltedSlotHeight(slot, flat.frame, degrees)
  return cut === 0 ? flat : flatFrame(slot, aspect, (cut / 100) * TRIM_PT, nameRoom)
}

/** The foot of a page's content, in percent: the folio's line is under it (`FOLIO_CLEAR_Y` of the server). */
const FOLIO_CLEAR_Y = 92

/** `tiltedSlotHeight` of the server: the height a slot keeps so that a tilted card's corner stays off the folio. */
const tiltedSlotHeight = (slot: Box, frame: Box, degrees: number): number => {
  const tilt = (Math.abs(degrees) * Math.PI) / 180
  const corner = frame.y + (frame.h * (1 + Math.cos(tilt)) + frame.w * Math.sin(tilt)) / 2
  const over = corner - FOLIO_CLEAR_Y
  if (over <= 0) return slot.h
  return slot.h - over - Math.min(over, Math.max(0, slot.h - frame.h) / 2)
}

/** `cut`, in points, comes off the slot's foot and from the photograph alone: the band keeps the caption's size. */
const flatFrame = (slot: Box, aspect: number, cut: number, nameRoom: number): PolaroidFrame => {
  const s: Box = {
    x: (slot.x / 100) * TRIM_PT,
    y: (slot.y / 100) * TRIM_PT,
    w: (slot.w / 100) * TRIM_PT,
    h: (slot.h / 100) * TRIM_PT,
  }
  const pad = 0.04 * Math.min(s.w, s.h)
  const band = Math.max(22, 0.14 * s.h)
  const avail: Box = { x: s.x, y: s.y, w: s.w - 2 * pad, h: s.h - pad - band - nameRoom - cut }
  const size = containBox(avail, aspect)
  const w = size.w + 2 * pad
  const h = size.h + pad + band + nameRoom
  const frame: Box = { x: s.x + (s.w - w) / 2, y: s.y + (s.h - cut - h) / 2, w, h }
  const photo: Box = { x: frame.x + pad, y: frame.y + pad, w: size.w, h: size.h }
  return { frame: pct(frame), photo: pct(photo), bandPt: band, padPct: (pad / TRIM_PT) * 100 }
}

/**
 * A font size, in points, that lets `text` fit a box: the PDF shrinks a title until it fits, and a
 * browser has no such thing, so the same loop runs here on an estimate of the width of a glyph.
 */
export const fitSize = (
  text: string,
  box: { readonly w: number; readonly h: number },
  size: number,
  minSize: number,
): number => {
  const widthPt = (box.w / 100) * TRIM_PT
  const heightPt = (box.h / 100) * TRIM_PT
  let current = size
  const height = (s: number): number => {
    const perLine = Math.max(1, Math.floor(widthPt / (s * 0.5)))
    return linesOf(text, perLine) * s * 1.2
  }
  while (height(current) > heightPt && current > minSize) current -= 0.5
  return current
}

/**
 * The size two columns of paragraphs are set at in a box, like the PDF's `drawColumns` (gutter 4 mm, 1.5 pt of
 * leading, 5 pt between paragraphs): the largest size down to the style's floor at which half the height of the
 * text fits one column (an estimate, as `fitSize`).
 */
export const fitColumnsSize = (
  paragraphs: readonly string[],
  box: { readonly w: number; readonly h: number },
  size: number,
  minSize: number,
): number => {
  const columnPt = (box.w / 100) * TRIM_PT * 0.5 - (4 * 72) / 25.4 / 2
  const heightPt = (box.h / 100) * TRIM_PT
  const needed = (s: number): number => {
    // 10 % off a line for the words that do not fill it, as the columns break between paragraphs.
    const perLine = Math.max(1, Math.floor((columnPt * 0.9) / (s * 0.5)))
    const lines = paragraphs.reduce((sum, p) => sum + Math.max(1, Math.ceil(p.length / perLine)), 0)
    return (lines * (s * 1.2 + 1.5) + paragraphs.length * 5) * 0.525
  }
  let current = size
  while (needed(current) > heightPt && current > minSize) current -= 0.5
  return current
}

/** A length in points as a percent of the page. */
export const ptPct = (points: number): number => (points / TRIM_PT) * 100

/** The lines a text takes: each line typed is one at least, a long one wraps (an estimate). */
const linesOf = (text: string, perLine: number): number =>
  text.split('\n').reduce((total, line) => total + Math.max(1, Math.ceil(line.length / perLine)), 0)

/** The height, in percent of the page, a text takes at this size in a box of this width (an estimate). */
export const usedPct = (text: string, widthPct: number, size: number): number => {
  const perLine = Math.max(1, Math.floor(((widthPct / 100) * TRIM_PT) / (size * 0.5)))
  return ptPct(linesOf(text, perLine) * size * 1.2)
}

/** The tilt of a photograph on its corners (Album noir), in degrees: the Souvenir hash, a quarter as wide. Same as the PDF's `cornersRotation`. */
export const cornersRotation = (photoId: string): number => polaroidRotation(photoId) / 4

const MM_PT = 72 / 25.4

/** The size of a photograph's corners, in points: 7.5 mm, or 0.22 of the short side of a small one. */
export const cornerSizePt = (frame: Box): number =>
  Math.min(7.5 * MM_PT, 0.22 * (Math.min(frame.w, frame.h) / 100) * TRIM_PT)

/** The tilt of a sticker: the Souvenir hash scaled to 1.2 degrees at most (the PDF's `stickerTilt`). */
export const stickerTilt = (id: string): number => (polaroidRotation(id) / 4) * 1.2

/** The sticker that hugs a photograph in a slot (percent), as `drawSticker` computes it in points. */
export const stickerFrame = (
  slot: Box,
  aspect: number,
  hero: boolean,
  captionRoom: number,
): { frame: Box; photo: Box; padPct: number; bandPt: number } => {
  const toPt = (v: number): number => (v / 100) * TRIM_PT
  const w = toPt(slot.w)
  const h = toPt(slot.h)
  const pad = Math.min(2.2 * MM_PT, 0.04 * Math.min(w, h))
  const size = hero ? 11 : 7.5
  const band = size * 1.25 + 6
  const caption = captionRoom
  const avail = {
    x: slot.x,
    y: slot.y,
    w: ((w - 2 * pad) / TRIM_PT) * 100,
    h: Math.max(((h - pad - band - caption) / TRIM_PT) * 100, (6 / 210) * 100),
  }
  const photo = containBox(avail, aspect)
  const frameW = photo.w + ptPct(2 * pad)
  const frameH = photo.h + ptPct(pad + band)
  const frame = {
    x: slot.x + (slot.w - frameW) / 2,
    y: slot.y + (slot.h - ptPct(caption) - frameH) / 2,
    w: frameW,
    h: frameH,
  }
  return {
    frame,
    photo: { x: frame.x + ptPct(pad), y: frame.y + ptPct(pad), w: photo.w, h: photo.h },
    padPct: ptPct(pad),
    bandPt: band,
  }
}

/** Hearts a photograph needs to be a favourite (mirrors `FAVOURITE_MIN_HEARTS` in `src/domain/book/bookPlan.ts`). */
export const FAVOURITE_MIN_HEARTS = 3

export interface AimStyle {
  readonly objectFit?: 'cover'
  readonly objectPosition?: string
  readonly transformOrigin?: string
  readonly transform?: string
  readonly clipPath?: string
}

export interface Aim {
  readonly x: number
  readonly y: number
  /** 1 to 3; absent = 1. */
  readonly zoom?: number
}

export const MIN_ZOOM = 1
export const MAX_ZOOM = 3

const between = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max)

/**
 * The region of the photograph a box of `boxAspect` shows (spec 47, 4.10): the largest one of the box's shape, shrunk by the
 * zoom, centred as near the point as the photograph's edges let it (the frame never leaves the photograph). The same rule as the
 * PDF's crop (`src/domain/book/bookFocal.ts`, `focalRegion`; a contract test holds the two equal). In pixels.
 */
export const focalRegion = (
  image: { readonly width: number; readonly height: number },
  boxAspect: number,
  focal: Aim,
): {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
} => {
  const wide = image.width / image.height > boxAspect
  const zoom = between(focal.zoom ?? 1, MIN_ZOOM, MAX_ZOOM)
  const width = (wide ? image.height * boxAspect : image.width) / zoom
  const height = (wide ? image.height : image.width / boxAspect) / zoom
  return {
    left: between(focal.x * image.width - width / 2, 0, image.width - width),
    top: between(focal.y * image.height - height / 2, 0, image.height - height),
    width,
    height,
  }
}

/** The region as CSS `object-position` percentages (what `object-fit: cover` needs, at zoom 1). */
export const focalObjectPosition = (
  image: { readonly width: number; readonly height: number },
  boxAspect: number,
  focal: Aim,
): { readonly x: number; readonly y: number } => {
  const region = focalRegion(image, boxAspect, { x: focal.x, y: focal.y })
  const roomX = image.width - region.width
  const roomY = image.height - region.height
  return {
    x: roomX < 1e-9 ? 50 : (region.left / roomX) * 100,
    y: roomY < 1e-9 ? 50 : (region.top / roomY) * 100,
  }
}

/**
 * The aspect (width over height) of the print a contained slot holds: the photograph's own, or, once the host cropped it, the
 * region they framed for the slot's shape (mirrors `framedPhoto` in `src/domain/book/bookFocal.ts`, held equal by a contract
 * test): a mounted print fills the box like the crop dialog's « Aperçu dans la page ».
 */
export const framedAspect = (
  photo: { readonly width: number; readonly height: number },
  slotAspect: number,
  focal: Aim | null | undefined,
): number => {
  if (focal == null) return photo.width / photo.height
  const region = focalRegion(photo, slotAspect, focal)
  return region.width / region.height
}

/**
 * What the `<img>` of a contained print spreads so it shows the host's crop: `shown` is the box `containBox` gave the framed
 * print (of its shape, so the cover crop of the region is exact). Nothing without a crop: the whole photograph, contained.
 */
export const framedStyle = (
  photo: { readonly width: number; readonly height: number },
  shown: { readonly w: number; readonly h: number },
  focal: Aim | null | undefined,
): AimStyle => (focal == null ? {} : { ...aimStyle(photo, shown, 1, focal), objectFit: 'cover' })

/**
 * The point a box that crops its photograph is aimed at (spec 53, P2): the host's, else the automatic one, else none
 * (the centre, what CSS does by itself). The same order as the PDF (`usedFocal`, `src/domain/book/bookFocal.ts`).
 */
export const aimFor = (place: {
  readonly focal?: Aim | null
  readonly autoFocal?: Aim | null
}): Aim | null => place.focal ?? place.autoFocal ?? null

/**
 * Riso's double page, in percent of one page: the photograph stops above a strip of paper, which carries the caption. The
 * PDF's measures (`RISO_WIDE_STRIP_MM` and `captionPlace`, `src/domain/book/bookCaptionLayout.ts`), held equal by a test.
 */
export const RISO_WIDE_H = ((210 - 14) / 210) * 100
export const RISO_WIDE_CAPTION = {
  x: (14 / 210) * 100,
  y: (198 / 210) * 100,
  w: (150 / 210) * 100,
  h: (8 / 210) * 100,
}

/**
 * The style of a photograph the host aimed, in a box of `box` (percent of the page) on a page `span` wide per unit of height:
 * what every style component that crops with `object-fit: cover` spreads onto its `<img>` (spec 47, 4.10). `object-position`
 * alone at zoom 1. Zoomed, the same cover crop is scaled about the point that puts the frame on the box's edges, and clipped (in
 * the image's own space, so no parent needs `overflow: hidden`) to what the box showed: plain CSS every browser knows, no
 * `object-view-box`. Nothing without a point: the book keeps its own crop.
 */
export const aimStyle = (
  photo: { readonly width: number; readonly height: number },
  box: { readonly w: number; readonly h: number },
  span: number,
  focal: Aim | null | undefined,
): AimStyle => {
  if (focal == null) return {}
  const aspect = (box.w * span) / box.h
  const at = focalObjectPosition(photo, aspect, focal)
  const objectPosition = `${at.x}% ${at.y}%`
  const zoom = between(focal.zoom ?? 1, MIN_ZOOM, MAX_ZOOM)
  if (zoom <= 1) return { objectPosition }
  // The zoom-1 region (what the box shows at rest) and the zoomed one inside it, as shares of the box.
  const rest = focalRegion(photo, aspect, { x: focal.x, y: focal.y })
  const now = focalRegion(photo, aspect, focal)
  const origin = (from: number, size: number, at0: number): number =>
    ((((from - at0) / size) * zoom) / (zoom - 1)) * 100
  const ox = origin(now.left, rest.width, rest.left)
  const oy = origin(now.top, rest.height, rest.top)
  const r = (value: number): number => Math.round(value * 10000) / 10000
  // The box's own rectangle in the image's space before it is scaled about the origin.
  const lo = (o: number): number => o - o / zoom
  const hi = (o: number): number => 100 - (o + (100 - o) / zoom)
  return {
    objectPosition,
    transformOrigin: `${r(ox)}% ${r(oy)}%`,
    transform: `scale(${r(zoom)})`,
    clipPath: `inset(${r(lo(oy))}% ${r(hi(ox))}% ${r(hi(oy))}% ${r(lo(ox))}%)`,
  }
}
