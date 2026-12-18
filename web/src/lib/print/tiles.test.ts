import { describe, expect, it } from 'vitest'
import {
  BLOCK_SIZE,
  CARREAU_BORDERS,
  CARREAU_MOTIFS,
  coloursOf,
  isCarreauBorder,
  isCarreauMotif,
  tileBlock,
  type TileShape,
} from './tiles'

const extent = (shape: TileShape): readonly [number, number, number, number] => {
  switch (shape.tag) {
    case 'rect':
      return [shape.x, shape.y, shape.x + shape.w, shape.y + shape.h]
    case 'circle':
      return [shape.cx - shape.r, shape.cy - shape.r, shape.cx + shape.r, shape.cy + shape.r]
    case 'ellipse':
      return [shape.cx - shape.ry, shape.cy - shape.ry, shape.cx + shape.ry, shape.cy + shape.ry]
    case 'path': {
      const numbers = [...shape.d.matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0]))
      const xs = numbers.filter((_, i) => i % 2 === 0)
      const ys = numbers.filter((_, i) => i % 2 === 1)
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
    }
  }
}

describe('the tile blocks of Carreau', () => {
  it('knows three patterns and two borders, and reads back only those', () => {
    expect(CARREAU_MOTIFS).toEqual(['marguerite', 'losange', 'croix'])
    expect(CARREAU_BORDERS).toEqual(['full', 'thin'])
    expect(isCarreauMotif('croix')).toBe(true)
    expect(isCarreauMotif('rayures')).toBe(false)
    expect(isCarreauBorder('thin')).toBe(true)
    expect(isCarreauBorder('wide')).toBe(false)
    expect(isCarreauBorder(undefined)).toBe(false)
  })

  it.each(CARREAU_MOTIFS)('%s uses at most four inks and is drawn in the event colour', (motif) => {
    const colours = coloursOf(tileBlock(motif))
    expect(colours.has('one')).toBe(true)
    expect(colours.size).toBeLessThanOrEqual(4)
  })

  it.each(CARREAU_MOTIFS)(
    '%s keeps three colours or fewer on any one of its four tiles',
    (motif) => {
      const shapes = tileBlock(motif)
      for (const [x, y] of [
        [0, 0],
        [100, 0],
        [0, 100],
        [100, 100],
      ] as const) {
        const inside = shapes.filter((shape) => {
          const [x0, y0, x1, y1] = extent(shape)
          // A shape belongs to the tile its centre is in.
          const cx = (x0 + x1) / 2
          const cy = (y0 + y1) / 2
          return cx >= x && cx < x + 100 && cy >= y && cy < y + 100
        })
        expect(coloursOf(inside).size, `${motif} tile ${x},${y}`).toBeLessThanOrEqual(3)
      }
    },
  )

  it.each(CARREAU_MOTIFS)('%s stays on its 200 x 200 canvas', (motif) => {
    for (const shape of tileBlock(motif)) {
      const [x0, y0, x1, y1] = extent(shape)
      // The daisy's corner diamonds and petals are cut by the canvas on purpose.
      const bleed = shape.tag === 'path' ? 40 : shape.tag === 'ellipse' ? 80 : 0
      expect(x0).toBeGreaterThanOrEqual(-bleed)
      expect(y0).toBeGreaterThanOrEqual(-bleed)
      expect(x1).toBeLessThanOrEqual(BLOCK_SIZE + bleed)
      expect(y1).toBeLessThanOrEqual(BLOCK_SIZE + bleed)
    }
  })

  it('draws eight petals round the daisy', () => {
    const petals = tileBlock('marguerite').filter((shape) => shape.tag === 'ellipse')
    expect(petals.map((petal) => (petal.tag === 'ellipse' ? petal.rotate : -1))).toEqual([
      0, 45, 90, 135, 180, 225, 270, 315,
    ])
  })
})
