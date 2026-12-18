/**
 * The typed lines of a Ronéo invitation sit a little askew, as a worn typewriter sets them (spec 46
 * §6.2): a rotation of at most 0.4 degree and a shift of at most 0.3 mm on an A6 (a shift in cqw, so it
 * scales with the card: 0.4 mm on an A5), from a seed, so the same paragraph is askew the same way
 * (in proportion) on the screen, on paper and in the image. The tilt is per paragraph, not per line. Pure.
 */

/** The mulberry32 generator of the mock-up: a stream of numbers in [0, 1) from an integer seed. */
export const seeded = (seed: number): (() => number) => {
  let a = seed | 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface Tilt {
  /** Degrees, within ±0.4. */
  readonly rotate: number
  /** Shift in cqw (0.3 mm is 0.286 cqw on an A6), within ±0.286. */
  readonly shift: number
}

export const MAX_ROTATE_DEG = 0.4
export const MAX_SHIFT_CQW = 0.286

/** The tilt of the line number `line` whose text is `text`: the seed is the line, as the mock-up's. */
export const tiltOf = (text: string, line: number): Tilt => {
  const next = seeded(text.length * 31 + line * 7)
  return {
    shift: (next() - 0.5) * 2 * MAX_SHIFT_CQW,
    rotate: (next() - 0.5) * 2 * MAX_ROTATE_DEG,
  }
}
