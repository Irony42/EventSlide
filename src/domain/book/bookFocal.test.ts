import { describe, expect, it } from 'vitest'
import {
  extractRect,
  focalObjectPosition,
  focalRegion,
  framedPhoto,
  MAX_ZOOM,
  MIN_ZOOM,
  temperedFocal,
  usedFocal,
  zoomOf,
} from './bookFocal'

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
  it.each(cases)('image %i x %i, box %f, point (%f, %f)', (w, h, aspect, fx, fy, ex, ey) => {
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

  it('a crop without zoom is the crop it always was: absent, 1 and out of range zooms', () => {
    const image = { width: 3000, height: 2000 }
    const old = focalRegion(image, 1, { x: 0.3, y: 0.6 })
    expect(focalRegion(image, 1, { x: 0.3, y: 0.6, zoom: 1 })).toEqual(old)
    expect(zoomOf({ x: 0, y: 0 })).toBe(1)
    expect(zoomOf({ x: 0, y: 0, zoom: 0.2 })).toBe(MIN_ZOOM)
    expect(zoomOf({ x: 0, y: 0, zoom: 9 })).toBe(MAX_ZOOM)
    expect(zoomOf({ x: 0, y: 0, zoom: 2 })).toBe(2)
  })

  it('shrinks the frame by the zoom, around the point, and keeps it inside the photograph', () => {
    const image = { width: 3000, height: 2000 }
    expect(focalRegion(image, 1, { x: 0.5, y: 0.5, zoom: 2 })).toEqual({
      left: 1000,
      top: 500,
      width: 1000,
      height: 1000,
    })
    for (const zoom of [1, 1.5, 3]) {
      for (const x of [0, 0.4, 1]) {
        for (const y of [0, 0.4, 1]) {
          const r = focalRegion(image, 1.5, { x, y, zoom })
          expect(r.left).toBeGreaterThanOrEqual(0)
          expect(r.top).toBeGreaterThanOrEqual(0)
          expect(r.left + r.width).toBeLessThanOrEqual(3000 + 1e-9)
          expect(r.top + r.height).toBeLessThanOrEqual(2000 + 1e-9)
          expect(r.width / r.height).toBeCloseTo(1.5, 9)
        }
      }
    }
    expect(focalRegion(image, 1, { x: 0, y: 1, zoom: 3 })).toEqual({
      left: 0,
      top: 2000 - 2000 / 3,
      width: 2000 / 3,
      height: 2000 / 3,
    })
  })

  it('ignores the zoom for object-position', () => {
    const image = { width: 3000, height: 2000 }
    expect(focalObjectPosition(image, 1, { x: 0.25, y: 0.9, zoom: 3 })).toEqual(
      focalObjectPosition(image, 1, { x: 0.25, y: 0.9 }),
    )
  })

  it('takes whole pixels of the zoomed region for the PDF', () => {
    const r = extractRect({ width: 3000, height: 2000 }, 1, { x: 0.5, y: 0.5, zoom: 2 })
    expect(r).toEqual({ left: 1000, top: 500, width: 1000, height: 1000 })
  })
})

describe('a cropped print is the region the host framed (the mounted and contained drawings)', () => {
  const image = { width: 3000, height: 2000 }

  it('is the photograph itself without a crop', () => {
    expect(framedPhoto(image, 0.7, null)).toBe(image)
    expect(framedPhoto(image, 0.7, undefined)).toBe(image)
  })

  it('has the shape of the box, whatever the photograph, so the print fills it', () => {
    for (const box of [0.7, 1, 1.5]) {
      const framed = framedPhoto(image, box, { x: 0.3, y: 0.6 })
      expect(framed.width / framed.height).toBeCloseTo(box, 9)
    }
  })

  it('is the very region the crop dialog shows, shrunk by the zoom', () => {
    const framed = framedPhoto(image, 0.7, { x: 0.5, y: 0.5, zoom: 2 })
    const region = focalRegion(image, 0.7, { x: 0.5, y: 0.5, zoom: 2 })
    expect(framed).toEqual({ width: region.width, height: region.height })
    expect(framed.height).toBeCloseTo(1000, 9)
  })
})

describe('the point of the book when the host set none (spec 53, P2)', () => {
  it.each([
    [
      'pulls a point at the foot back to the middle: never below it',
      { x: 0.5, y: 0.87 },
      { x: 0.5, y: 0.5 },
    ],
    ['follows a point above the middle half way', { x: 0.5, y: 0.1 }, { x: 0.5, y: 0.3 }],
    ['follows a point to one side half way', { x: 0.9, y: 0.5 }, { x: 0.7, y: 0.5 }],
    ['and to the other', { x: 0, y: 0.5 }, { x: 0.25, y: 0.5 }],
  ])('%s', (_, auto, want) => {
    const at = temperedFocal(auto)
    expect(at.x).toBeCloseTo(want.x, 9)
    expect(at.y).toBeCloseTo(want.y, 9)
  })

  const host = { x: 0.1, y: 0.9, zoom: 2 }
  const auto = { x: 0.9, y: 0.1 }

  it("is the host's, else the automatic one, else none", () => {
    expect(usedFocal(host, auto, false)).toEqual(host)
    expect(usedFocal(null, auto, false)).toEqual(temperedFocal(auto))
    expect(usedFocal(undefined, null, false)).toBeNull()
    expect(usedFocal(null, undefined, false)).toBeNull()
  })

  it('never recrops a photograph held whole but by the host’s own point', () => {
    expect(usedFocal(null, auto, true)).toBeNull()
    expect(usedFocal(host, auto, true)).toEqual(host)
  })
})
