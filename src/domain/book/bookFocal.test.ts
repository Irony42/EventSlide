import { describe, expect, it } from 'vitest'
import { extractRect, focalObjectPosition, focalRegion } from './bookFocal'

/** Spec 47, 4.10: the crop rule. The same cases as the web's `bookGeometry.test.ts`: the PDF and the preview must agree. */
const cases: [number, number, number, number, number, number, number][] = [
  [3000, 2000, 1, 0, 0.5, 0, 50],
  [3000, 2000, 1, 1, 0.5, 100, 50],
  [3000, 2000, 1, 0.5, 0.5, 50, 50],
  [3000, 2000, 1, 0.25, 0.9, 0, 50],
  [2000, 3000, 1, 0.5, 0, 50, 0],
  [2000, 3000, 1, 0.5, 0.5, 50, 50],
  [2000, 2000, 1, 0.1, 0.9, 50, 50],
  [3000, 2000, 2, 0.5, 0.2, 50, 0],
]

describe('the crop the host aimed', () => {
  it.each(cases)('%i x %i, box %d, point (%d, %d): %d %%, %d %%', (w, h, aspect, fx, fy, ex, ey) => {
    const at = focalObjectPosition({ width: w, height: h }, aspect, { x: fx, y: fy })
    expect(at.x).toBeCloseTo(ex, 6)
    expect(at.y).toBeCloseTo(ey, 6)
  })

  it('takes the largest region of the box shape, centred on the point when the edges allow', () => {
    expect(focalRegion({ width: 3000, height: 2000 }, 1, { x: 0.5, y: 0.5 })).toEqual({
      left: 500,
      top: 0,
      width: 2000,
      height: 2000,
    })
    expect(focalRegion({ width: 2000, height: 3000 }, 2, { x: 0.5, y: 0.5 })).toEqual({
      left: 0,
      top: 1000,
      width: 2000,
      height: 1000,
    })
  })

  it('never leaves the image, whatever the point', () => {
    for (const x of [0, 0.3, 1]) {
      for (const y of [0, 0.7, 1]) {
        const r = extractRect({ width: 1999, height: 1501 }, 0.8, { x, y })
        expect(r.left).toBeGreaterThanOrEqual(0)
        expect(r.top).toBeGreaterThanOrEqual(0)
        expect(r.left + r.width).toBeLessThanOrEqual(1999)
        expect(r.top + r.height).toBeLessThanOrEqual(1501)
        expect(r.width).toBeGreaterThan(0)
      }
    }
  })

  it('never makes an empty rectangle of an extreme box', () => {
    const r = extractRect({ width: 100, height: 100 }, 1e-6, { x: 0.5, y: 0.5 })
    expect(r.width).toBeGreaterThanOrEqual(1)
    expect(r.height).toBeLessThanOrEqual(100)
  })
})
