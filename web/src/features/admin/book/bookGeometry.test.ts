import { describe, expect, it } from 'vitest'
import {
  aimStyle,
  focalObjectPosition,
  focalRegion,
  TRIM_PT,
  containBox,
  cornerSizePt,
  cornersRotation,
  drawnBox,
  fitColumnsSize,
  fitSize,
  usedPct,
  framedAspect,
  framedStyle,
  polaroidFrame,
  polaroidRotation,
} from './bookGeometry'

describe('fitColumnsSize (the guest book columns shrink like the PDF)', () => {
  const box = { w: 85, h: 70 }
  it('keeps 11.5 pt for a few words and shrinks a long flow down to the floor', () => {
    expect(fitColumnsSize(['Bravo', '— Léa'], box, 11.5, 9)).toBe(11.5)
    const long = fitColumnsSize(
      Array.from({ length: 12 }, () => 'x'.repeat(260)),
      box,
      11.5,
      9,
    )
    expect(long).toBeLessThan(11.5)
    expect(long).toBeGreaterThanOrEqual(9)
    expect(fitColumnsSize(['x'.repeat(40000)], box, 11.5, 9)).toBe(9)
  })
})

describe('polaroidRotation', () => {
  it('tilts a photograph the same way every time, within four degrees', () => {
    // The same two vectors are pinned by the server's `bookColours.test.ts`: one hash, two implementations.
    expect(polaroidRotation('photo-1')).toBe(polaroidRotation('photo-1'))
    expect(polaroidRotation('photo-1')).toBeCloseTo(-1.54, 2)
    expect(polaroidRotation('photo-2')).toBeCloseTo(2.27, 2)
    for (const id of ['a', 'b', 'c', 'd', 'e']) {
      expect(Math.abs(polaroidRotation(id))).toBeLessThanOrEqual(4)
    }
  })
})

describe('containBox', () => {
  it('keeps the shape of the photograph and centres it', () => {
    const box = containBox({ x: 0, y: 0, w: 100, h: 100 }, 2)
    expect(box).toEqual({ x: 0, y: 25, w: 100, h: 50 })
    expect(containBox({ x: 0, y: 0, w: 100, h: 100 }, 0.5)).toEqual({ x: 25, y: 0, w: 50, h: 100 })
  })
})

describe('polaroidFrame', () => {
  it('hugs the photograph: a border on three sides and a band under it, centred in the slot', () => {
    const { frame, photo, bandPt, padPct } = polaroidFrame({ x: 17, y: 8, w: 66, h: 62 }, 4 / 3)
    expect(photo.w / photo.h).toBeCloseTo(4 / 3, 5)
    expect(frame.x + frame.w / 2).toBeCloseTo(17 + 33, 5)
    expect(frame.y + frame.h / 2).toBeCloseTo(8 + 31, 5)
    expect(photo.x - frame.x).toBeCloseTo(padPct, 5)
    expect(frame.x + frame.w - (photo.x + photo.w)).toBeCloseTo(padPct, 5)
    expect(frame.y + frame.h - (photo.y + photo.h)).toBeCloseTo((bandPt / TRIM_PT) * 100, 5)
  })

  it('has the measures drawBook computes for a square slot', () => {
    // Slot 40 % x 40 % of 595.28 pt: pad 9.52 pt, band max(22, 33.3) = 33.3 pt.
    const { bandPt, padPct } = polaroidFrame({ x: 10, y: 10, w: 40, h: 40 }, 1)
    expect(bandPt).toBeCloseTo(33.33, 1)
    expect(padPct).toBeCloseTo(1.6, 3)
  })
})

describe('fitSize', () => {
  it('keeps the size a short title asks for, and shrinks a long one down to the floor', () => {
    const box = { w: 60, h: 22 }
    expect(fitSize('Camille & Sacha', box, 34, 16)).toBe(34)
    const long = fitSize('x'.repeat(80), box, 34, 16)
    expect(long).toBeLessThan(34)
    expect(long).toBeGreaterThanOrEqual(16)
    expect(fitSize('x'.repeat(4000), box, 34, 16)).toBe(16)
  })
})

describe('a text typed on several lines', () => {
  it('is estimated by its lines, a short one as much as a long one', () => {
    const box = { w: 60, h: 22 }
    expect(fitSize('a\n'.repeat(11) + 'a', box, 34, 16)).toBe(16)
    expect(usedPct('a\n\nb', 60, 20)).toBeCloseTo(3 * usedPct('a', 60, 20), 9)
  })
})

describe('cornersRotation', () => {
  it('is a quarter of the polaroid tilt, so within one degree, and the same as the PDF', () => {
    expect(cornersRotation('photo-1')).toBeCloseTo(polaroidRotation('photo-1') / 4, 9)
    expect(cornersRotation('photo-1')).toBeCloseTo(-1.54 / 4, 2)
    expect(Math.abs(cornersRotation('photo-77'))).toBeLessThanOrEqual(1)
  })

  it('makes a corner 7.5 mm on a large photograph and smaller on a small one', () => {
    expect(cornerSizePt({ x: 0, y: 0, w: 40, h: 30 })).toBeCloseTo(7.5 * (72 / 25.4), 6)
    expect(cornerSizePt({ x: 0, y: 0, w: 10, h: 8 })).toBeLessThan(7.5 * (72 / 25.4))
  })
})

describe('focalObjectPosition mirrors the PDF crop (spec 47, 4.10)', () => {
  // The same cases as `src/domain/book/bookFocal.test.ts`: the two rules must give the same answer.
  const cases: [number, number, number, number, number, number, number][] = [
    // image w, h, box aspect, focal x, y, expected x %, y %
    [3000, 2000, 1, 0, 0.5, 0, 50],
    [3000, 2000, 1, 1, 0.5, 100, 50],
    [3000, 2000, 1, 0.5, 0.5, 50, 50],
    [3000, 2000, 1, 0.25, 0.9, 0, 50],
    [2000, 3000, 1, 0.5, 0, 50, 0],
    [2000, 3000, 1, 0.5, 0.5, 50, 50],
    [2000, 2000, 1, 0.1, 0.9, 50, 50],
    [3000, 2000, 2, 0.5, 0.2, 50, 0],
  ]
  it.each(cases)('image %i x %i, box %f, point (%f, %f)', (w, h, aspect, fx, fy, ex, ey) => {
    const at = focalObjectPosition({ width: w, height: h }, aspect, { x: fx, y: fy })
    expect(at.x).toBeCloseTo(ex, 6)
    expect(at.y).toBeCloseTo(ey, 6)
  })
})

describe('the zoomed crop mirrors the PDF crop (spec 47, 4.10)', () => {
  // The same cases as `src/domain/book/bookFocal.test.ts`.
  const image = { width: 3000, height: 2000 }
  it('shrinks the frame by the zoom, around the point, inside the photograph', () => {
    expect(focalRegion(image, 1, { x: 0.5, y: 0.5, zoom: 2 })).toEqual({
      left: 1000,
      top: 500,
      width: 1000,
      height: 1000,
    })
    expect(focalRegion(image, 1, { x: 0, y: 1, zoom: 3 })).toEqual({
      left: 0,
      top: 2000 - 2000 / 3,
      width: 2000 / 3,
      height: 2000 / 3,
    })
    expect(focalRegion(image, 1, { x: 0.3, y: 0.6, zoom: 1 })).toEqual(
      focalRegion(image, 1, { x: 0.3, y: 0.6 }),
    )
    expect(focalRegion(image, 1, { x: 0.5, y: 0.5, zoom: 9 }).width).toBeCloseTo(2000 / 3, 9)
    expect(focalRegion(image, 1, { x: 0.5, y: 0.5, zoom: 0.1 }).width).toBe(2000)
  })
  it('gives object-position at zoom 1, and a scale about an origin with a clip once zoomed', () => {
    expect(focalObjectPosition(image, 1, { x: 0.25, y: 0.9, zoom: 3 })).toEqual(
      focalObjectPosition(image, 1, { x: 0.25, y: 0.9 }),
    )
    const box = { w: 50, h: 50 }
    expect(aimStyle(image, box, 2, { x: 0.5, y: 0.5, zoom: 1 })).toEqual({
      objectPosition: '50% 50%',
    })
    // Centred, zoom 2: the zoomed frame is the middle half of the box, so the origin is the middle and the clip the middle half.
    const zoomed = aimStyle(image, { w: 100, h: 100 }, 1, { x: 0.5, y: 0.5, zoom: 2 })
    expect(zoomed).toEqual({
      objectPosition: '50% 50%',
      transformOrigin: '50% 50%',
      transform: 'scale(2)',
      clipPath: 'inset(25% 25% 25% 25%)',
    })
    // Aimed at the top left corner: the frame sits on the box's corner, so the origin is the corner itself.
    const corner = aimStyle(image, { w: 100, h: 100 }, 1, { x: 0, y: 0, zoom: 2 })
    expect(corner.transformOrigin).toBe('0% 0%')
    expect(corner.clipPath).toBe('inset(0% 50% 50% 0%)')
    expect(JSON.stringify(zoomed)).not.toContain('view-box')
    expect(JSON.stringify(zoomed)).not.toContain('ViewBox')
  })
  it('maps the frame onto the box: what the clip keeps, once scaled, is the whole box', () => {
    const zoom = 2.5
    const style = aimStyle(image, { w: 80, h: 50 }, 1.4, { x: 0.7, y: 0.3, zoom })
    const [ox, oy] = style.transformOrigin!.match(/[\d.]+/g)!.map(Number) as [number, number]
    const [top, right, bottom, left] = style.clipPath!.match(/[\d.]+/g)!.map(Number) as [
      number,
      number,
      number,
      number,
    ]
    // The kept rectangle, scaled about the origin, spans the box edge to edge.
    expect(ox + (left - ox) * zoom).toBeCloseTo(0, 2)
    expect(ox + (100 - right - ox) * zoom).toBeCloseTo(100, 2)
    expect(oy + (top - oy) * zoom).toBeCloseTo(0, 2)
    expect(oy + (100 - bottom - oy) * zoom).toBeCloseTo(100, 2)
  })
})

describe('drawnBox, where a photograph really is', () => {
  const slot = { x: 10, y: 10, w: 80, h: 60 }
  it('is the slot of a covering photograph', () => {
    expect(drawnBox({ ...slot, contain: false }, { width: 100, height: 100 })).toEqual({
      ...slot,
      contain: false,
    })
  })
  it('is the part of the slot a contained photograph fills', () => {
    expect(drawnBox({ ...slot, contain: true }, { width: 100, height: 100 })).toEqual({
      x: 20,
      y: 10,
      w: 60,
      h: 60,
    })
  })
  it('is the whole slot of a contained photograph the host cropped: the framed region fills it', () => {
    const cropped = { ...slot, contain: true, focal: { x: 0.5, y: 0.5, zoom: 2 } }
    const box = drawnBox(cropped, { width: 3000, height: 2000 })
    expect(box.w).toBeCloseTo(80, 6)
    expect(box.h).toBeCloseTo(60, 6)
  })
})

describe('aimStyle', () => {
  const image = { width: 3000, height: 2000 }
  it('says nothing without a point, so the book keeps its own crop', () => {
    expect(aimStyle(image, { w: 50, h: 50 }, 1, null)).toEqual({})
    expect(aimStyle(image, { w: 50, h: 50 }, 1, undefined)).toEqual({})
  })
  it('turns the point into object-position for the box shape, a double page counting twice as wide', () => {
    expect(aimStyle(image, { w: 50, h: 50 }, 1, { x: 0, y: 0.5 })).toEqual({
      objectPosition: '0% 50%',
    })
    expect(aimStyle(image, { w: 100, h: 100 }, 2, { x: 0.5, y: 0 })).toEqual({
      objectPosition: '50% 0%',
    })
  })
})

describe('framedAspect mirrors framedPhoto of the PDF (a cropped print is the region framed)', () => {
  const image = { width: 3000, height: 2000 }
  it('is the photograph’s own shape without a crop, the slot’s with one', () => {
    expect(framedAspect(image, 0.7, null)).toBe(1.5)
    expect(framedAspect(image, 0.7, undefined)).toBe(1.5)
    for (const box of [0.7, 1, 1.5]) {
      expect(framedAspect(image, box, { x: 0.3, y: 0.6, zoom: 2 })).toBeCloseTo(box, 9)
    }
  })

  it('styles the print as the cover crop of the region, and not at all without one', () => {
    const shown = { w: 40, h: 60 }
    expect(framedStyle(image, shown, null)).toEqual({})
    const style = framedStyle(image, shown, { x: 0.5, y: 0.5, zoom: 2 })
    expect(style.objectFit).toBe('cover')
    expect(style.transform).toBe('scale(2)')
    expect(framedStyle(image, shown, { x: 0, y: 0.5 }).objectPosition).toBe('0% 50%')
  })
})

describe('a tilted Polaroid in the preview', () => {
  it('keeps its lower corner above the folio line, as the PDF does', () => {
    const slot = { x: 8, y: 8, w: 84, h: 84 }
    const { frame } = polaroidFrame(slot, 3 / 4, 4)
    const tilt = (4 * Math.PI) / 180
    const corner = frame.y + frame.h / 2 + (frame.h * Math.cos(tilt) + frame.w * Math.sin(tilt)) / 2

    expect(corner).toBeLessThanOrEqual(92.01)
    expect(corner).toBeGreaterThan(91)
    expect(polaroidFrame(slot, 3 / 4).frame.h).toBeGreaterThan(frame.h)
  })
})
