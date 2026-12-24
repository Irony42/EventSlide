import { describe, expect, it } from 'vitest'
import { polaroidFrame, polaroidRoom } from './drawBook'
import { tiltedSlotHeight } from '../../../domain/book/bookStyles'

const slot = { x: 100, y: 50, w: 300, h: 400 }

describe('polaroidFrame', () => {
  it.each([
    ['a 3:4 portrait', 300, 400],
    ['a 4:3 landscape', 400, 300],
    ['a square', 500, 500],
    ['a panorama', 900, 300],
  ])('hugs %s: the photograph keeps its shape and the border is even on three sides', (_name, width, height) => {
    const { pad } = polaroidRoom(slot)

    const { frame, photo } = polaroidFrame(slot, { width, height })

    expect(photo.w / photo.h).toBeCloseTo(width / height, 6)
    expect(photo.x - frame.x).toBeCloseTo(pad, 6)
    expect(photo.y - frame.y).toBeCloseTo(pad, 6)
    expect(frame.x + frame.w - (photo.x + photo.w)).toBeCloseTo(pad, 6)
  })

  it('has no white band inside it: the frame is the photograph plus the border plus the caption band', () => {
    const { pad, band } = polaroidRoom(slot)

    const { frame, photo } = polaroidFrame(slot, { width: 300, height: 400 })

    expect(frame.w).toBeCloseTo(photo.w + 2 * pad, 6)
    expect(frame.h).toBeCloseTo(photo.h + pad + band, 6)
  })

  it('stays inside its slot and is centred in it', () => {
    for (const [width, height] of [
      [300, 400],
      [400, 300],
      [900, 300],
    ] as const) {
      const { frame } = polaroidFrame(slot, { width, height })

      expect(frame.x).toBeGreaterThanOrEqual(slot.x - 1e-6)
      expect(frame.y).toBeGreaterThanOrEqual(slot.y - 1e-6)
      expect(frame.x + frame.w).toBeLessThanOrEqual(slot.x + slot.w + 1e-6)
      expect(frame.y + frame.h).toBeLessThanOrEqual(slot.y + slot.h + 1e-6)
      expect(frame.x + frame.w / 2).toBeCloseTo(slot.x + slot.w / 2, 6)
      expect(frame.y + frame.h / 2).toBeCloseTo(slot.y + slot.h / 2, 6)
    }
  })

  it('leaves room for a caption: the band is at least 22 pt', () => {
    expect(polaroidRoom({ x: 0, y: 0, w: 100, h: 80 }).band).toBe(22)
    expect(polaroidRoom(slot).band).toBeCloseTo(56, 6)
  })
})

describe('a tilted Polaroid at the foot of a page', () => {
  const corner = (f: { y: number; w: number; h: number }, degrees: number): number => {
    const tilt = (degrees * Math.PI) / 180
    return f.y + f.h / 2 + (f.h * Math.cos(tilt) + f.w * Math.sin(tilt)) / 2
  }

  it.each([
    ['fills its slot', { width: 300, height: 400 }],
    ['has room above and under it', { width: 400, height: 300 }],
    ['has a little room', { width: 100, height: 112 }],
  ])('keeps its lower corner above the folio line when it %s', (_name, image) => {
    const slot = { x: 40, y: 40, w: 420, h: 420 }
    const flat = polaroidFrame(slot, image).frame
    const floor = corner(flat, 4) - 6
    const h = tiltedSlotHeight(slot, flat, -4, floor)
    const fitted = polaroidFrame(slot, image, slot.h - h).frame

    expect(corner(fitted, 4)).toBeLessThanOrEqual(floor + 0.01)
    expect(corner(fitted, 4)).toBeGreaterThan(floor - 2)
  })

  it('leaves a card that clears the line where it was', () => {
    const slot = { x: 40, y: 40, w: 200, h: 200 }
    const flat = polaroidFrame(slot, { width: 300, height: 400 }).frame

    expect(tiltedSlotHeight(slot, flat, 4, 600)).toBe(slot.h)
  })
})
