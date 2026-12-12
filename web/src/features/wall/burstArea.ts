import type { FxArea } from '../../lib/particles/effects'
import type { BurstArea } from '../../lib/particles/ambiances'

/** A rectangle in screen pixels, as `getBoundingClientRect` gives it. */
export interface Rect {
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
}

export interface BurstScene {
  /** The burst layer's own rectangle: the answer is in fractions of it. */
  readonly layer: Rect
  /** The arriving photograph as painted (its tile in a mosaic, its picture in the spotlight). */
  readonly photo: Rect
  /** Every photograph on screen, the arriving one included: the free ground is what they leave. */
  readonly photos: readonly Rect[]
  /** What a burst may never cover: caption bars and blocks, the join card, the top-centre column. */
  readonly keepOuts: readonly Rect[]
  /** The spotlight keeps its burst near the middle of its photograph (fractions of the layer). */
  readonly middle?: FxArea | undefined
}

/** The clearance left around a caption, a card or a tile's edge, as a share of the layer's height. */
export const CLEARANCE = 0.012

/** A place narrower than this share of the layer's height holds no node worth drawing. */
const SMALLEST = 0.04

const widthOf = (r: Rect): number => r.right - r.left
const heightOf = (r: Rect): number => r.bottom - r.top
const sizeOf = (r: Rect): number => Math.max(0, widthOf(r)) * Math.max(0, heightOf(r))

const intersect = (a: Rect, b: Rect): Rect => ({
  left: Math.max(a.left, b.left),
  top: Math.max(a.top, b.top),
  right: Math.min(a.right, b.right),
  bottom: Math.min(a.bottom, b.bottom),
})

const grow = (r: Rect, by: number): Rect => ({
  left: r.left - by,
  top: r.top - by,
  right: r.right + by,
  bottom: r.bottom + by,
})

const isEmpty = (r: Rect): boolean => widthOf(r) <= 0 || heightOf(r) <= 0

/** `r` without `cut`: up to four disjoint pieces (above, below, then left and right of it). */
const subtract = (r: Rect, cut: Rect): Rect[] => {
  const overlap = intersect(r, cut)
  if (isEmpty(overlap)) return [r]
  return [
    { left: r.left, top: r.top, right: r.right, bottom: overlap.top },
    { left: r.left, top: overlap.bottom, right: r.right, bottom: r.bottom },
    { left: r.left, top: overlap.top, right: overlap.left, bottom: overlap.bottom },
    { left: overlap.right, top: overlap.top, right: r.right, bottom: overlap.bottom },
  ].filter((piece) => !isEmpty(piece))
}

const without = (pieces: readonly Rect[], cuts: readonly Rect[]): Rect[] =>
  cuts.reduce<Rect[]>((left, cut) => left.flatMap((piece) => subtract(piece, cut)), [...pieces])

/**
 * Where the arrival burst may draw (art review 12/12): on the arriving photograph, clear of its caption,
 * of the join card and of every other tile, or in the free ground around the tiles. The rectangle is
 * the photograph's largest clear part (near its middle in the spotlight); `also` lists the other clear
 * parts and the free ground, each a place a node may live in whole (`lib/particles/ambiances/confine.ts`).
 * Undefined when the photograph has no clear part at all: the layer's default then applies.
 */
export const burstAreaOf = ({
  layer,
  photo,
  photos,
  keepOuts,
  middle,
}: BurstScene): BurstArea | undefined => {
  const w = widthOf(layer)
  const h = heightOf(layer)
  if (w <= 0 || h <= 0) return undefined
  const gap = CLEARANCE * h
  const smallest = SMALLEST * h
  const shrink = (r: Rect): Rect => grow(r, -gap)
  const fraction = (r: Rect): FxArea => ({
    x0: (r.left - layer.left) / w,
    x1: (r.right - layer.left) / w,
    y0: (r.top - layer.top) / h,
    y1: (r.bottom - layer.top) / h,
  })
  const usable = (r: Rect): boolean => widthOf(r) >= smallest && heightOf(r) >= smallest
  const cuts = keepOuts.filter((r) => !isEmpty(r)).map((r) => grow(r, gap))
  const own = intersect(photo, layer)
  if (isEmpty(own)) return undefined
  // Clear of the photograph's own edge (a rounded corner, a frame) and, by as much, of what it carries.
  const clear = without([shrink(own)], cuts).filter(usable)
  const centre =
    middle === undefined
      ? null
      : {
          left: layer.left + middle.x0 * w,
          right: layer.left + middle.x1 * w,
          top: layer.top + middle.y0 * h,
          bottom: layer.top + middle.y1 * h,
        }
  const candidates = centre === null ? clear : clear.map((r) => intersect(r, centre))
  const main = candidates.filter(usable).sort((a, b) => sizeOf(b) - sizeOf(a))[0]
  if (main === undefined) return undefined
  const others = photos.filter((r) => !isEmpty(r)).map((r) => grow(r, gap))
  const ground = without([layer], [...others, ...cuts]).filter(usable)
  return { ...fraction(main), also: [...clear, ...ground].map(fraction) }
}

const rectOf = (node: Element): Rect => {
  const box = node.getBoundingClientRect()
  return { left: box.left, top: box.top, right: box.right, bottom: box.bottom }
}

/** A photograph's painted rectangle: its picture inside its frame (the spotlight's frame is the screen). */
const paintedOf = (frame: Element): Rect => {
  const media = frame.querySelector('img, video')
  const outer = rectOf(frame)
  if (media === null) return outer
  const inner = intersect(rectOf(media), outer)
  return isEmpty(inner) ? outer : inner
}

/** What a burst must never cover, as the wall marks it. */
export const KEEP_OUT_SELECTOR =
  'figcaption, [data-testid="wall-invite"], [data-wall-top-centre] > *, [data-wall-announcement-band], [data-wall-announcement-pill]'

/**
 * Reads the wall on screen for `burstAreaOf`: the arriving photograph (`newestId`, else the
 * spotlight's front slide), every photograph, and what is marked to keep out.
 */
export const readBurstArea = (
  root: ParentNode,
  layer: Rect,
  newestId: string | null,
  middle?: FxArea,
): BurstArea | undefined => {
  const frames = Array.from(root.querySelectorAll<HTMLElement>('[data-photo-id]'))
  const arriving =
    frames.find((node) => newestId !== null && node.dataset['photoId'] === newestId) ??
    root.querySelector<HTMLElement>('[data-testid="wall-slide"]') ??
    undefined
  if (arriving === undefined) return undefined
  return burstAreaOf({
    layer,
    photo: paintedOf(arriving),
    photos: frames.map(paintedOf),
    keepOuts: Array.from(root.querySelectorAll(KEEP_OUT_SELECTOR)).map(rectOf),
    middle,
  })
}
