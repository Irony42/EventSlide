import { describe, expect, it } from 'vitest'
import {
  narrowedWidth,
  placeBubble,
  TOUR_GAP,
  TOUR_MARGIN,
  TOUR_MIN_WIDTH,
  unionOf,
} from './tourPlacement'

const VIEWPORT = { width: 1280, height: 800 }
const BUBBLE = { width: 340, height: 200 }

describe('placeBubble', () => {
  it('puts the bubble on the preferred side when it fits there', () => {
    const target = { top: 100, left: 900, width: 300, height: 500 }

    const placed = placeBubble(target, BUBBLE, VIEWPORT, 'left')

    expect(placed.side).toBe('left')
    expect(placed.left).toBe(900 - TOUR_GAP - BUBBLE.width)
    expect(placed.top).toBe(100)
  })

  it('falls back to below when the preferred side has no room', () => {
    const target = { top: 100, left: 20, width: 300, height: 100 }

    const placed = placeBubble(target, BUBBLE, VIEWPORT, 'left')

    expect(placed.side).toBe('bottom')
    expect(placed.top).toBe(200 + TOUR_GAP)
  })

  it('goes above an element at the bottom of the screen', () => {
    const target = { top: 650, left: 100, width: 600, height: 120 }

    expect(placeBubble(target, BUBBLE, VIEWPORT, 'bottom').side).toBe('top')
  })

  it('keeps the whole bubble inside the viewport, even beside a wide element at its edge', () => {
    const target = { top: 100, left: 1100, width: 170, height: 40 }

    const placed = placeBubble(target, BUBBLE, VIEWPORT, 'bottom')

    expect(placed.left + BUBBLE.width).toBeLessThanOrEqual(VIEWPORT.width - TOUR_MARGIN)
    expect(placed.left).toBeGreaterThanOrEqual(TOUR_MARGIN)
  })

  it('keeps the bubble on screen when the element is taller than the screen', () => {
    const target = { top: -200, left: 100, width: 600, height: 1400 }

    const placed = placeBubble(target, BUBBLE, VIEWPORT, 'bottom')

    expect(placed.top).toBeGreaterThanOrEqual(TOUR_MARGIN)
    expect(placed.top + BUBBLE.height).toBeLessThanOrEqual(VIEWPORT.height - TOUR_MARGIN)
  })

  it('hides as little of the element as it can when no side has room', () => {
    // No room anywhere, even narrowed: 52 px of its width under a bubble on the right, 280 below.
    const target = { top: 90, left: 100, width: 684, height: 588 }

    const placed = placeBubble(
      target,
      { width: TOUR_MIN_WIDTH, height: 240 },
      { width: 1024, height: 768 },
      'bottom',
    )

    expect(placed.side).toBe('right')
    expect(placed.left).toBe(1024 - TOUR_MARGIN - TOUR_MIN_WIDTH)
  })

  it('keeps the pointer on the bubble', () => {
    const target = { top: 100, left: 1200, width: 60, height: 40 }

    const placed = placeBubble(target, BUBBLE, VIEWPORT, 'bottom')

    expect(placed.arrow).toBeGreaterThanOrEqual(18)
    expect(placed.arrow).toBeLessThanOrEqual(BUBBLE.width - 36)
  })
})

describe('narrowedWidth', () => {
  const SHORT = { width: 1280, height: 720 }
  const TOUR = { width: 352, height: 217 }

  it('leaves the bubble its own width when it fits on a side', () => {
    const target = { top: 100, left: 304, width: 620, height: 200 }

    expect(narrowedWidth(target, TOUR, SHORT)).toBeNull()
  })

  it('narrows the bubble to the room beside a card nearly as tall as the window', () => {
    // The "Maintenant" card at 1280×720.
    const target = { top: 65, left: 304, width: 620, height: 591 }

    const width = narrowedWidth(target, TOUR, SHORT)

    expect(width).toBe(1280 - 924 - TOUR_GAP - TOUR_MARGIN)
    const placed = placeBubble(target, { width: width ?? 0, height: 240 }, SHORT, 'bottom')
    expect(placed.side).toBe('right')
    expect(placed.left).toBe(924 + TOUR_GAP)
  })

  it('takes the wider side, on the left as on the right', () => {
    const target = { top: 65, left: 356, width: 620, height: 591 }

    expect(narrowedWidth(target, TOUR, SHORT)).toBe(356 - TOUR_GAP - TOUR_MARGIN)
  })

  it('never gets too narrow to read, even with no room beside', () => {
    const target = { top: 65, left: 100, width: 1100, height: 591 }

    expect(narrowedWidth(target, TOUR, SHORT)).toBe(TOUR_MIN_WIDTH)
  })

  it('never widens a bubble that is already small', () => {
    const target = { top: 65, left: 100, width: 1100, height: 591 }

    expect(narrowedWidth(target, { width: 200, height: 217 }, SHORT)).toBe(200)
  })
})

describe('unionOf', () => {
  it('is the smallest box around every box', () => {
    expect(
      unionOf([
        { top: 10, left: 10, width: 100, height: 50 },
        { top: 30, left: 200, width: 100, height: 60 },
      ]),
    ).toEqual({ top: 10, left: 10, width: 290, height: 80 })
  })

  it('is nothing for no box', () => {
    expect(unionOf([])).toBeNull()
  })
})
