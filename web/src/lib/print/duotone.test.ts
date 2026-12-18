import { describe, expect, it } from 'vitest'
import {
  DUOTONE_PERCENTILE,
  MAX_DUOTONE_PIXELS,
  boxBlur,
  duotonePixels,
  duotoneSize,
  duotoneWidth,
  percentileOf,
  washOf,
} from './duotone'

const INK = [90, 45, 140] as const
const WASH = [185, 164, 214] as const

const grey = (levels: readonly number[]): Uint8ClampedArray => {
  const rgba = new Uint8ClampedArray(levels.length * 4)
  levels.forEach((l, i) => rgba.set([l, l, l, 255], i * 4))
  return rgba
}
const pixel = (rgba: Uint8ClampedArray, i: number): number[] => [...rgba.slice(i * 4, i * 4 + 4)]

describe('duotone', () => {
  it('finds the level under which the given share of pixels lie', () => {
    const luma = Uint8Array.from({ length: 100 }, (_, i) => i)
    expect(percentileOf(luma, 0.4)).toBe(39)
    expect(DUOTONE_PERCENTILE).toBe(0.4)
  })

  it('blurs a plane to the mean of its neighbourhood', () => {
    const plane = Uint8Array.from([0, 0, 0, 0, 90, 0, 0, 0, 0])
    const blurred = boxBlur(plane, 3, 3, 1)
    expect(blurred[4]).toBeCloseTo(10)
    expect(blurred[0]).toBeCloseTo(22.5)
  })

  it('sets every pixel to one of the two inks, opaque, and the dark ones to the ink', () => {
    const levels = Array.from({ length: 64 }, (_, i) => (i < 32 ? 20 : 235))
    const rgba = grey(levels)
    duotonePixels(rgba, 8, 8, INK, WASH)
    expect(pixel(rgba, 24)).toEqual([...INK, 255])
    expect(pixel(rgba, 40)).toEqual([...WASH, 255])
    for (let i = 0; i < 64; i++) {
      expect([
        [...INK, 255],
        [...WASH, 255],
      ]).toContainEqual(pixel(rgba, i))
    }
  })

  it('keeps a flat picture one clean wash, not a grain of ink', () => {
    const rgba = grey(new Array<number>(64).fill(128))
    duotonePixels(rgba, 8, 8, INK, WASH)
    for (let i = 0; i < 64; i++) expect(pixel(rgba, i)).toEqual([...WASH, 255])
  })

  it('thins an ink toward white', () => {
    expect(washOf([0, 0, 0], 0.5)).toEqual([128, 128, 128])
    expect(washOf([10, 20, 30], 0)).toEqual([10, 20, 30])
  })

  it('sizes the canvas from the format: an A5 sheet needs more pixels than a story', () => {
    expect(duotoneWidth('paper', 42)).toBeGreaterThan(duotoneWidth('story', 70) * 0.9)
    expect(duotoneWidth('square', 100)).toBe(1080)
    expect(duotoneWidth('paper', 0)).toBe(64)
  })

  it('never passes the pixel budget, whatever the box', () => {
    const { width, height } = duotoneSize(6000, 1)
    expect(width * height).toBeLessThanOrEqual(MAX_DUOTONE_PIXELS)
    expect(duotoneSize(520, 42 / 30)).toEqual({ width: 520, height: 371 })
  })
})
