import { describe, expect, it } from 'vitest'
import {
  HALFTONE_CELL,
  HALFTONE_COLUMNS,
  coverCrop,
  discsPath,
  halftoneDiscs,
  halftoneSize,
  luminanceOf,
} from './halftone'

const grid = (columns: number, rows: number, value: (c: number, r: number) => number): number[] =>
  Array.from({ length: columns * rows }, (_, i) => value(i % columns, Math.floor(i / columns)))

describe('halftone', () => {
  it('sizes the drawing from the frame: 100 columns of 9 units, rows on a staggered grid', () => {
    const size = halftoneSize(72 / 42)
    expect(size.columns).toBe(HALFTONE_COLUMNS)
    expect(size.width).toBe(HALFTONE_COLUMNS * HALFTONE_CELL)
    expect(size.height).toBe(Math.round(900 / (72 / 42)))
    expect(size.rows).toBe(Math.round(size.height / (HALFTONE_CELL * 0.866)))
  })

  it('reads the luminance of RGBA pixels, white 1 and black 0', () => {
    const [white, black] = luminanceOf([255, 255, 255, 255, 0, 0, 0, 255])
    expect(white).toBeCloseTo(1, 9)
    expect(black).toBe(0)
    expect(luminanceOf([255, 0, 0, 255])[0]).toBeCloseTo(0.2126, 4)
  })

  it('draws bigger discs where the picture is dark than where it is white', () => {
    const columns = 20
    const rows = 10
    // The left half dark, the right half white.
    const discs = halftoneDiscs(
      grid(columns, rows, (c) => (c < 10 ? 0.1 : 1)),
      columns,
      rows,
    )
    const left = discs.filter((d) => d.x < (HALFTONE_CELL * columns) / 2)
    const right = discs.filter((d) => d.x >= (HALFTONE_CELL * columns) / 2)
    const mean = (list: typeof discs) => list.reduce((sum, d) => sum + d.r, 0) / (list.length || 1)
    expect(mean(left)).toBeGreaterThan(mean(right))
  })

  it('never draws a disc wider than 0.6 of a cell, nor under half a unit', () => {
    const discs = halftoneDiscs(
      grid(30, 20, (c, r) => ((c * 7 + r * 13) % 17) / 16),
      30,
      20,
    )
    expect(discs.length).toBeGreaterThan(0)
    for (const disc of discs) {
      expect(disc.r).toBeLessThanOrEqual(HALFTONE_CELL * 0.6 + 1e-9)
      expect(disc.r).toBeGreaterThanOrEqual(0.5)
    }
  })

  it('offsets every second row by half a cell, as a hex grid', () => {
    const discs = halftoneDiscs(
      grid(10, 4, () => 0.2),
      10,
      4,
    )
    const first = discs.filter((d) => d.y < HALFTONE_CELL)
    const second = discs.filter((d) => d.y > HALFTONE_CELL && d.y < 2 * HALFTONE_CELL)
    const shift = Math.min(...second.map((d) => d.x)) - Math.min(...first.map((d) => d.x))
    expect(shift).toBeCloseTo(HALFTONE_CELL / 2, 5)
  })

  it('is empty for an empty or short grid, and is the same for the same grid', () => {
    expect(halftoneDiscs([], 10, 10)).toEqual([])
    expect(halftoneDiscs([0.5], 10, 10)).toEqual([])
    const values = grid(12, 8, (c, r) => (c + r) / 20)
    expect(halftoneDiscs(values, 12, 8)).toEqual(halftoneDiscs(values, 12, 8))
  })

  it('writes the discs as one vector path of two arcs each, no raster', () => {
    const path = discsPath([
      { x: 10, y: 20, r: 3 },
      { x: 30, y: 20, r: 2.5 },
    ])
    expect(path.match(/M/g)).toHaveLength(2)
    expect(path.match(/a/g)).toHaveLength(4)
    expect(path).not.toContain('data:')
    expect(discsPath([])).toBe('')
  })

  it('crops like object-fit cover at the focus, as object-position does', () => {
    // A wide picture shown in a squarer frame: the crop is the full height, slid by the focus.
    const wide = { width: 400, height: 100 }
    expect(coverCrop(wide, 2, 0, 0)).toEqual({ x: 0, y: 0, width: 200, height: 100 })
    expect(coverCrop(wide, 2, 1, 0)).toEqual({ x: 200, y: 0, width: 200, height: 100 })
    expect(coverCrop(wide, 2, 0.5, 0).x).toBe(100)
    const tall = { width: 100, height: 400 }
    expect(coverCrop(tall, 2, 0, 1)).toEqual({ x: 0, y: 350, width: 100, height: 50 })
    expect(coverCrop(tall, 2, 0, 5).y).toBe(350)
  })
})

describe('halftone, defensive reads', () => {
  it('reads a pixel buffer with holes as black rather than failing', () => {
    // eslint-disable-next-line no-sparse-arrays
    const holes = [, , , 255] as unknown as number[]
    expect(luminanceOf(holes)).toEqual([0])
  })

  it('draws nothing from a grid shorter than its frame', () => {
    expect(halftoneDiscs([0.5, 0.5], 4, 4)).toEqual([])
    expect(halftoneDiscs([], 2, 2)).toEqual([])
  })
})
