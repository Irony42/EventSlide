import { describe, expect, it } from 'vitest'
import { DARK_EASE, DARK_MEAN, liftFor, MAX_GAMMA, MIN_GAMMA, TARGET_MEAN } from './bookRetouch'

describe('liftFor', () => {
  it('leaves a normal or bright photograph alone', () => {
    expect(liftFor(200)).toBe(1)
    expect(liftFor(128)).toBe(1)
    expect(liftFor(DARK_MEAN)).toBe(1)
  })

  it('lifts a very dark photograph by the cap, and no more', () => {
    expect(liftFor(40)).toBe(MAX_GAMMA)
    expect(liftFor(5)).toBe(MAX_GAMMA)
  })

  it('never lifts a black frame, nor reads what is not a number', () => {
    expect(liftFor(0)).toBe(1)
    expect(liftFor(-3)).toBe(1)
    expect(liftFor(Number.NaN)).toBe(1)
  })

  it('is always between 1 and the cap, and grows as the photograph darkens', () => {
    let previous = 1
    for (let mean = DARK_MEAN; mean >= 1; mean -= 1) {
      const gamma = liftFor(mean)
      expect(gamma).toBeGreaterThanOrEqual(1)
      expect(gamma).toBeLessThanOrEqual(MAX_GAMMA)
      expect(gamma).toBeGreaterThanOrEqual(previous)
      previous = gamma
    }
  })

  it('eases in under the threshold: two near-identical photographs are not treated differently', () => {
    expect(liftFor(DARK_MEAN - 0.5)).toBeLessThan(MIN_GAMMA + 0.05)
    expect(liftFor(DARK_MEAN - DARK_EASE)).toBeGreaterThan(1.1)
  })

  it('takes a moderately dark photograph to its target, not past it', () => {
    const mean = 62
    const gamma = liftFor(mean)

    expect(255 * (mean / 255) ** (1 / gamma)).toBeLessThanOrEqual(TARGET_MEAN + 0.5)
    expect(255 * (mean / 255) ** (1 / gamma)).toBeGreaterThan(mean)
  })

  it('does not touch the pixels for a lift too small to matter', () => {
    for (let mean = DARK_MEAN - 3; mean < DARK_MEAN; mean += 0.5) {
      const gamma = liftFor(mean)
      expect(gamma === 1 || gamma >= MIN_GAMMA).toBe(true)
    }
  })
})
