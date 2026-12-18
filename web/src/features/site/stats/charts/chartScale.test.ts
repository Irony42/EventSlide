import { describe, expect, it } from 'vitest'
import { heatStep, niceCeiling, ticksUpTo } from './chartScale'

describe('niceCeiling', () => {
  it.each([
    [0, 1],
    [-3, 1],
    [Number.NaN, 1],
    [1, 1],
    [1.1, 2],
    [2.2, 2.5],
    [3, 5],
    [7, 10],
    [180, 200],
    [620, 1000],
    [0.03, 0.05],
  ])('rounds %s up to %s', (value, expected) => {
    expect(niceCeiling(value)).toBeCloseTo(expected)
  })
})

describe('ticksUpTo', () => {
  it('spaces the ticks evenly from zero to the ceiling, both included', () => {
    expect(ticksUpTo(200, 4)).toEqual([0, 50, 100, 150, 200])
  })
})

describe('heatStep', () => {
  it('is empty for nothing, for no maximum, and for under 5 % of the maximum', () => {
    expect(heatStep(0, 100)).toBe(0)
    expect(heatStep(4, 100)).toBe(0)
    expect(heatStep(10, 0)).toBe(0)
  })

  it('leaves the empty step at 5 % of the maximum and tops out at the fifth for the maximum', () => {
    expect(heatStep(5, 100)).toBeGreaterThan(0)
    expect(heatStep(100, 100)).toBe(5)
  })

  it('climbs with the value, on a square-root scale', () => {
    const steps = [10, 25, 50, 75, 100].map((value) => heatStep(value, 100))
    expect(steps).toEqual([...steps].sort((a, b) => a - b))
    expect(new Set(steps).size).toBeGreaterThan(3)
  })
})
