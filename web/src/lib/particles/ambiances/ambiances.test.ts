import { describe, expect, it, vi } from 'vitest'
import tokens from '../../../design-system/tokens.css?raw'
import { useFakeAnimate } from '../../../testing/fakeAnimate'
import { FX_AMBIANCES, seeded } from '../particles'
import { createAmbientScene, createBurstScene } from '../scenes'
import { AMBIANCES, hidesStaticGarland } from '.'

const layer = (): HTMLElement => document.createElement('div')

describe('the ambiance registry', () => {
  useFakeAnimate()

  it('has exactly one entry per key of FX_AMBIANCES, with positive caps', () => {
    expect(Object.keys(AMBIANCES).sort()).toEqual([...FX_AMBIANCES].sort())
    for (const key of FX_AMBIANCES) {
      const entry = AMBIANCES[key]
      expect(entry.burst).toBeGreaterThan(0)
      const caps = Object.values(entry.ambient)
      expect(caps.length).toBeGreaterThan(0)
      caps.forEach((cap) => expect(cap).toBeGreaterThan(0))
    }
  })

  it.each(FX_AMBIANCES)('%s draws its ambient decor only from families it declared', (key) => {
    // `pool()` throws on an undeclared family, so a scene that outgrew its caps table fails here.
    const scene = createAmbientScene(key, layer(), { level: 'full', rnd: seeded(7) })
    scene.pools.forEach((pool) => expect(pool.live).toBeLessThanOrEqual(pool.cap))
    scene.stop()
  })

  it('refuses a pool family the ambiance did not declare', () => {
    const spy = vi.spyOn(AMBIANCES.noces, 'createAmbient').mockImplementation((ctx) => {
      ctx.pool('undeclared')
    })
    try {
      expect(() => createAmbientScene('noces', layer(), { level: 'full' })).toThrow(
        'declares no ambient family',
      )
    } finally {
      spy.mockRestore()
    }
  })

  it.each(FX_AMBIANCES)('%s plays one burst that fits its front cap, on the photo area', (key) => {
    const scene = createBurstScene(key, layer(), { level: 'full', rnd: seeded(3) })
    expect(scene.fire({ x0: 0.2, x1: 0.8, y0: 0.2, y1: 0.6 })).toBeGreaterThan(0)
    expect(scene.pools[0]!.peak).toBeLessThanOrEqual(AMBIANCES[key].burst)
  })

  it.each(FX_AMBIANCES)('%s lists exactly its own --fx tokens that tokens.css declares', (key) => {
    const declared = [...tokens.matchAll(new RegExp(`(--fx-${key}-[a-z-]+)\\s*:`, 'g'))].map(
      ([, name]) => name,
    )
    expect([...AMBIANCES[key].palette].sort()).toEqual([...declared].sort())
  })

  it('opts only the Veillée and the Guinguette in to hiding its static garland (a one-line opt-in per ambiance)', () => {
    const optedIn = FX_AMBIANCES.filter((key) => hidesStaticGarland(key))
    expect(optedIn).toEqual(['veillee', 'guinguette'])
  })
})
