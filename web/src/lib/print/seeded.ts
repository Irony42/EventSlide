/**
 * Seeded randomness of the printed designs (spec 46): the same text always draws the same card,
 * never `Math.random`. xmur3 turns a string into a seed, mulberry32 draws floats in [0, 1) from it.
 */

/** The seed's hash: xmur3, turning a string into a stream of 32-bit numbers. */
const xmur = (text: string): (() => number) => {
  let h = 1779033703 ^ text.length
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 3432918353)
    h = (h << 13) | (h >>> 19)
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507)
    h = Math.imul(h ^ (h >>> 13), 3266489909)
    return (h ^= h >>> 16) >>> 0
  }
}

/** mulberry32: a small generator, one float in [0, 1) per call. */
const mulberry32 = (seed: number): (() => number) => {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const rngOf = (seed: string): (() => number) => mulberry32(xmur(seed)())
