import { describe, expect, it } from 'vitest'
import { autoFocalFrom } from './autoFocal'

describe('autoFocalFrom (spec 53, P2)', () => {
  it('reads the point as shares of the image it was found in', () => {
    expect(autoFocalFrom({ x: 64, y: 300 }, { width: 256, height: 400 })).toEqual({ x: 0.25, y: 0.75 })
  })

  it('keeps a point outside the image on its edge', () => {
    expect(autoFocalFrom({ x: -4, y: 500 }, { width: 256, height: 400 })).toEqual({ x: 0, y: 1 })
  })

  it.each([
    ['no x', { x: undefined, y: 1 }, { width: 2, height: 2 }],
    ['no y', { x: 1, y: undefined }, { width: 2, height: 2 }],
    ['a point that is not a number', { x: Number.NaN, y: 1 }, { width: 2, height: 2 }],
    ['an endless point', { x: 1, y: Number.POSITIVE_INFINITY }, { width: 2, height: 2 }],
    ['no width', { x: 1, y: 1 }, { width: 0, height: 2 }],
    ['no height', { x: 1, y: 1 }, { width: 2, height: 0 }],
  ])('answers nothing for %s', (_, at, size) => {
    expect(autoFocalFrom(at, size)).toBeNull()
  })
})
