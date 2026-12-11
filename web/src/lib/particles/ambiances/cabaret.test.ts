import { describe, expect, it, vi } from 'vitest'
import { useFakeAnimate } from '../../../testing/fakeAnimate'
import { seeded } from '../particles'
import { createAmbientScene, createBurstScene } from '../scenes'

const layer = (): HTMLElement => document.createElement('div')
const family = (scene: { pools: readonly { cap: number; live: number }[] }, cap: number) =>
  scene.pools.find((p) => p.cap === cap)

describe('the Cabaret wall', () => {
  const animations = useFakeAnimate()

  it('lights 48 marquee bulbs at full and 24 at half', () => {
    const full = createAmbientScene('cabaret', layer(), { level: 'full', rnd: seeded(4) })
    const half = createAmbientScene('cabaret', layer(), { level: 'half', rnd: seeded(4) })
    expect(family(full, 48)!.live).toBe(48)
    expect(family(half, 24)!.live).toBe(24)
  })

  it('alternates two phases of bulbs 0.8 s apart', () => {
    createAmbientScene('cabaret', layer(), { level: 'full', rnd: seeded(4) })
    const bulbs = animations.started.filter((a) => a.timing.duration === 1600)
    expect(bulbs).toHaveLength(48)
    expect(new Set(bulbs.map((a) => a.timing.delay))).toEqual(new Set([0, -800]))
  })

  it('swings two beams at full and one at half', () => {
    const full = createAmbientScene('cabaret', layer(), { level: 'full', rnd: seeded(4) })
    const half = createAmbientScene('cabaret', layer(), { level: 'half', rnd: seeded(4) })
    expect(family(full, 2)!.live).toBe(2)
    expect(family(half, 1)!.live).toBe(1)
  })

  it('drops the star glints and the footlights on a low machine', () => {
    const full = createAmbientScene('cabaret', layer(), { level: 'full', rnd: seeded(4) })
    const half = createAmbientScene('cabaret', layer(), { level: 'half', rnd: seeded(4) })
    expect(full.pools.map((p) => p.cap)).toEqual(expect.arrayContaining([8, 16]))
    expect(half.pools.map((p) => p.cap)).not.toContain(4)
    expect(half.pools.map((p) => p.cap)).not.toContain(8)
    expect(half.pools).toHaveLength(full.pools.length - 2)
  })

  it('sweeps a spotlight every 14 to 24 s', () => {
    vi.useFakeTimers()
    createAmbientScene('cabaret', layer(), { level: 'full', rnd: seeded(4) })
    const before = animations.started.length
    vi.advanceTimersByTime(13_999)
    expect(animations.started.length).toBe(before)
    vi.advanceTimersByTime(10_002)
    expect(animations.started.filter((a) => a.timing.duration === 2400)).toHaveLength(1)
    vi.useRealTimers()
  })

  it('flashes amber and races the bulbs on arrival at full, not at half', () => {
    const full = createBurstScene('cabaret', layer(), { level: 'full', rnd: seeded(6) })
    full.fire()
    expect(animations.started.filter((a) => a.timing.duration === 700)).toHaveLength(16)
    expect(animations.started.filter((a) => a.timing.duration === 1400)).toHaveLength(1)
    animations.started.length = 0
    createBurstScene('cabaret', layer(), { level: 'half', rnd: seeded(6) }).fire()
    expect(animations.started.filter((a) => a.timing.duration === 700)).toHaveLength(0)
    expect(animations.started.filter((a) => a.timing.duration === 1400)).toHaveLength(0)
  })

  it('drops the glow of the marquee bulbs below full', () => {
    const glow = (level: 'full' | 'half' | 'static'): string[] => {
      const root = layer()
      createAmbientScene('cabaret', root, { level, rnd: seeded(4) })
      return [...root.querySelectorAll<HTMLElement>('*')]
        .map((n) => n.style.boxShadow)
        .filter((v) => v !== '')
    }
    expect(glow('full').some((v) => v !== 'none')).toBe(true)
    expect(glow('half').every((v) => v === 'none')).toBe(true)
    expect(glow('static').every((v) => v === 'none')).toBe(true)
  })
})
