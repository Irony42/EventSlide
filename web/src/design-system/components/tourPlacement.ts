/**
 * Where a guided tour's bubble goes beside the element it explains. Pure, so the geometry is
 * tested without a browser.
 */

export type TourSide = 'top' | 'bottom' | 'left' | 'right'

export interface Box {
  readonly top: number
  readonly left: number
  readonly width: number
  readonly height: number
}

export interface Size {
  readonly width: number
  readonly height: number
}

export interface TourPlacement {
  readonly top: number
  readonly left: number
  readonly side: TourSide
  /** Where the bubble's pointer sits along its edge, from the bubble's own start. */
  readonly arrow: number
}

/** Room kept between the bubble and the lit element, and between the bubble and the viewport. */
export const TOUR_GAP = 14
export const TOUR_MARGIN = 12
/** The narrowest the bubble gets to stand beside a region: below it the words turn into a column. */
export const TOUR_MIN_WIDTH = 280

/** The smallest box holding every one of `boxes`; `null` for none. */
export const unionOf = (boxes: readonly Box[]): Box | null => {
  if (boxes.length === 0) return null
  const top = Math.min(...boxes.map((box) => box.top))
  const left = Math.min(...boxes.map((box) => box.left))
  const bottom = Math.max(...boxes.map((box) => box.top + box.height))
  const right = Math.max(...boxes.map((box) => box.left + box.width))
  return { top, left, width: right - left, height: bottom - top }
}

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(value, Math.max(min, max)))

const fits = (side: TourSide, target: Box, bubble: Size, viewport: Size): boolean => {
  switch (side) {
    case 'bottom':
      return target.top + target.height + TOUR_GAP + bubble.height <= viewport.height - TOUR_MARGIN
    case 'top':
      return target.top - TOUR_GAP - bubble.height >= TOUR_MARGIN
    case 'left':
      return target.left - TOUR_GAP - bubble.width >= TOUR_MARGIN
    case 'right':
      return target.left + target.width + TOUR_GAP + bubble.width <= viewport.width - TOUR_MARGIN
  }
}

const SIDES: readonly TourSide[] = ['bottom', 'top', 'right', 'left']

/**
 * The width to lay the bubble out at when it fits on no side of `target` as it is: what the wider
 * of the two sides leaves it, never under `TOUR_MIN_WIDTH`. `null` when it fits somewhere and keeps
 * its own width. A card nearly as tall as a 1280×720 window leaves no room above or below, and
 * 22 px too little beside it. With less room than that minimum it narrows all the same,
 * to hide less of the region. The height goes with the width, so the caller measures it again.
 */
export const narrowedWidth = (target: Box, bubble: Size, viewport: Size): number | null => {
  if (SIDES.some((side) => fits(side, target, bubble, viewport))) return null
  const beside = Math.max(target.left, viewport.width - (target.left + target.width))
  const room = Math.floor(beside - TOUR_GAP - TOUR_MARGIN)
  return Math.min(bubble.width, Math.max(TOUR_MIN_WIDTH, room))
}

/** Where the bubble lands on `side`, kept inside the viewport on both axes. */
const cornerOn = (
  side: TourSide,
  target: Box,
  bubble: Size,
  viewport: Size,
): { readonly top: number; readonly left: number } => {
  const top =
    side === 'bottom'
      ? target.top + target.height + TOUR_GAP
      : side === 'top'
        ? target.top - TOUR_GAP - bubble.height
        : target.top
  const left =
    side === 'right'
      ? target.left + target.width + TOUR_GAP
      : side === 'left'
        ? target.left - TOUR_GAP - bubble.width
        : target.left
  return {
    top: clamp(top, TOUR_MARGIN, viewport.height - bubble.height - TOUR_MARGIN),
    left: clamp(left, TOUR_MARGIN, viewport.width - bubble.width - TOUR_MARGIN),
  }
}

/** How much of `target` the bubble hides once it is placed on `side`, in square pixels. */
const hiddenOn = (side: TourSide, target: Box, bubble: Size, viewport: Size): number => {
  const { top, left } = cornerOn(side, target, bubble, viewport)
  const across =
    Math.min(left + bubble.width, target.left + target.width) - Math.max(left, target.left)
  const down = Math.min(top + bubble.height, target.top + target.height) - Math.max(top, target.top)
  return Math.max(0, across) * Math.max(0, down)
}

/**
 * The preferred side when the bubble fits there, else the first side it fits on, else the side
 * where it hides the least of the lit element. The bubble is then kept inside the viewport on both
 * axes, whatever that costs the pointer: a bubble whose buttons leave the screen is the one failure
 * this must not have.
 */
export const placeBubble = (
  target: Box,
  bubble: Size,
  viewport: Size,
  preferred: TourSide = 'bottom',
): TourPlacement => {
  const order: readonly TourSide[] = [preferred, ...SIDES]
  const hidden = (side: TourSide): number => hiddenOn(side, target, bubble, viewport)
  const side =
    order.find((candidate) => fits(candidate, target, bubble, viewport)) ??
    order.reduce((best, candidate) => (hidden(candidate) < hidden(best) ? candidate : best))
  const { top, left } = cornerOn(side, target, bubble, viewport)

  // The pointer aims at the start of the lit element, a little in, and stays on the bubble.
  const arrow =
    side === 'bottom' || side === 'top'
      ? clamp(target.left + 28 - left, 18, bubble.width - 36)
      : clamp(target.top + 26 - top, 18, bubble.height - 36)

  return { top, left, side, arrow }
}
