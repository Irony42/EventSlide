import { describe, expect, it } from 'vitest'
import { seeded, type FX_AMBIANCES } from '../particles'
import { createBurstScene } from '../scenes'
import { useFakeAnimate } from '../../../testing/fakeAnimate'
import { AMBIANCES } from '.'

/** The ceilings of the approved mock-ups (« Ce qui bouge »): a change here is a decision, not a drift. */
const CEILINGS: Record<string, { ambient: Record<string, number>; burst: number }> = {
  eventslide: { ambient: { veils: 3, sparkles: 18, dust: 8, cards: 18 }, burst: 64 },
  guinguette: { ambient: { bulbs: 22, fireflies: 14, glow: 1, bokeh: 7, wave: 22 }, burst: 80 },
  riviera: { ambient: { waves: 3, glints: 18, boats: 1, gulls: 3, clouds: 3, glow: 1 }, burst: 70 },
  champs: { ambient: { grass: 3, pollen: 16, seeds: 8, rays: 3, glow: 1 }, burst: 80 },
  bivouac: {
    ambient: { stars: 54, coals: 14, embers: 28, glow: 1, smoke: 2, shoot: 1 },
    burst: 76,
  },
  cabaret: { ambient: { beams: 2, dust: 22, sparks: 8, bulbs: 48, foot: 16, spot: 1 }, burst: 64 },
  noces: { ambient: { petals: 14, bokeh: 10, glints: 12, drift: 8 }, burst: 64 },
  billetdoux: { ambient: { hearts: 12, petals: 16, bokeh: 9, hung: 7, threads: 7 }, burst: 64 },
  sortilege: { ambient: { mist: 4, fireflies: 16, glows: 5, moon: 1, bats: 1 }, burst: 56 },
}

describe('the caps of the nine « wahou » ambiances', () => {
  useFakeAnimate()

  it.each(Object.keys(CEILINGS))('%s declares exactly the mock-up caps', (key) => {
    const entry = AMBIANCES[key as (typeof FX_AMBIANCES)[number]]
    expect(entry.ambient).toEqual(CEILINGS[key]!.ambient)
    expect(entry.burst).toBe(CEILINGS[key]!.burst)
  })

  it.each(Object.keys(CEILINGS))('%s burst draws within its cap, at full and at half', (key) => {
    const ambiance = key as (typeof FX_AMBIANCES)[number]
    const cap = CEILINGS[key]!.burst
    const full = createBurstScene(ambiance, document.createElement('div'), {
      level: 'full',
      rnd: seeded(5),
    }).fire()
    const half = createBurstScene(ambiance, document.createElement('div'), {
      level: 'half',
      rnd: seeded(5),
    }).fire()
    expect(full).toBeLessThanOrEqual(cap)
    expect(full).toBeGreaterThan(cap * 0.5)
    expect(half).toBeLessThanOrEqual(Math.ceil(cap / 2))
    expect(half).toBeGreaterThan(0)
  })
})
