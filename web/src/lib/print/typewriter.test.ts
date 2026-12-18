import { describe, expect, it } from 'vitest'
import { MAX_ROTATE_DEG, MAX_SHIFT_CQW, seeded, tiltOf } from './typewriter'

describe('the typewriter tilt', () => {
  it('is the same for the same line, and differs between lines', () => {
    expect(tiltOf('Samedi 13 mars', 1)).toEqual(tiltOf('Samedi 13 mars', 1))
    expect(tiltOf('Samedi 13 mars', 1)).not.toEqual(tiltOf('Samedi 13 mars', 2))
  })

  it('never turns a line by more than 0.4 degree or shifts it by more than 0.3 mm', () => {
    for (let line = 0; line < 200; line++) {
      const { rotate, shift } = tiltOf('x'.repeat(line % 37), line)
      expect(Math.abs(rotate)).toBeLessThanOrEqual(MAX_ROTATE_DEG)
      expect(Math.abs(shift)).toBeLessThanOrEqual(MAX_SHIFT_CQW)
    }
  })

  it('draws numbers in [0, 1) from a seed, the same each time', () => {
    const a = seeded(7)
    const b = seeded(7)
    for (let i = 0; i < 20; i++) {
      const n = a()
      expect(n).toBe(b())
      expect(n).toBeGreaterThanOrEqual(0)
      expect(n).toBeLessThan(1)
    }
  })
})
