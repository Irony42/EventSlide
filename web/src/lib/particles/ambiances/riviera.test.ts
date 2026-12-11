import { describe, expect, it, vi } from 'vitest'
import { useFakeAnimate } from '../../../testing/fakeAnimate'
import { seeded } from '../particles'
import { createAmbientScene, createBurstScene } from '../scenes'
import { AMBIANCES, hidesStaticGarland } from '.'

const layer = (): HTMLElement => document.createElement('div')

describe('the Riviera wall', () => {
  const animations = useFakeAnimate()

  it('keeps the sea to a thin band at the foot: three waves, none above 12 % of the height', () => {
    const root = layer()
    const scene = createAmbientScene('riviera', root, { level: 'full', rnd: seeded(3) })
    const waves = scene.pools[0]!
    expect(waves.cap).toBe(3)
    expect(waves.live).toBe(3)
    const sea = [...root.children].filter(
      (n) => (n as HTMLElement).style.transformOrigin === '50% 100%',
    )
    expect(sea).toHaveLength(3)
    const wave = animations.started.filter((a) => Number(a.timing.duration) >= 24000).slice(0, 3)
    expect(wave).toHaveLength(3)
    wave.forEach((a) => {
      const y = Number(/, (-?[\d.]+)px, 0\)/.exec(String(a.keyframes[0]!['transform']))?.[1])
      expect(y).toBeGreaterThanOrEqual(720 * 0.88)
    })
  })

  it('scrolls each wave by exactly one tile so the loop has no seam', () => {
    createAmbientScene('riviera', layer(), { level: 'full', rnd: seeded(3) })
    const waves = animations.started.filter(
      (a) => a.timing.iterations === Infinity && a.keyframes.length === 2,
    )
    expect(waves).toHaveLength(3)
    const tiles = waves.map(
      (a) => -Number(/translate3d\((-[\d.]+)px/.exec(String(a.keyframes[0]!['transform']))?.[1]),
    )
    expect(tiles.sort((a, b) => a - b)).toEqual([240, 320, 400])
    waves.forEach((a) => expect(String(a.keyframes[1]!['transform'])).toMatch(/translate3d\(0px/))
  })

  it('twinkles 18 glints, sails one boat and lets at most three gulls cross', () => {
    vi.useFakeTimers()
    const scene = createAmbientScene('riviera', layer(), { level: 'full', rnd: seeded(3) })
    const [, glints, boats, gulls] = scene.pools
    expect([glints!.cap, glints!.live]).toEqual([18, 18])
    expect([boats!.cap, boats!.live]).toEqual([1, 1])
    expect(gulls!.cap).toBe(3)
    vi.advanceTimersByTime(1300)
    expect(gulls!.live).toBe(1)
    vi.advanceTimersByTime(120000)
    expect(gulls!.peak).toBeLessThanOrEqual(3)
    expect(animations.started.some((a) => a.timing.duration === 110000)).toBe(true)
  })

  it('flaps a gull with scaleY on transform only', () => {
    vi.useFakeTimers()
    createAmbientScene('riviera', layer(), { level: 'full', rnd: seeded(3) })
    vi.advanceTimersByTime(1300)
    const gull = animations.started.find(
      (a) => (a.timing.duration as number) >= 13000 && (a.timing.duration as number) <= 18000,
    )!
    const scales = new Set(
      gull.keyframes.map((k) => /scale\(1, ([\d.]+)\)/.exec(String(k['transform']))?.[1]),
    )
    expect(scales.size).toBe(2)
  })

  it('leaves clouds, the sunset glow and the back wave out at half', () => {
    const full = createAmbientScene('riviera', layer(), { level: 'full', rnd: seeded(3) })
    const half = createAmbientScene('riviera', layer(), { level: 'half', rnd: seeded(3) })
    expect(full.pools).toHaveLength(6)
    expect(half.pools).toHaveLength(4)
    expect(half.pools[0]!.live).toBe(2)
  })

  it('freezes the sea at static: boat at rest, no gull, no animation', () => {
    vi.useFakeTimers()
    const before = animations.started.length
    const scene = createAmbientScene('riviera', layer(), { level: 'static', rnd: seeded(3) })
    vi.advanceTimersByTime(60000)
    expect(animations.started.length).toBe(before)
    const [, , boats, gulls] = scene.pools
    expect(boats!.live).toBe(1)
    expect(gulls!.live).toBe(0)
  })

  it('does not hide the static garland: it draws none', () => {
    expect(hidesStaticGarland('riviera')).toBe(false)
  })

  it('arrives as a spray of glints from the sea, a foam band, a flare, a ripple and a crown', () => {
    const scene = createBurstScene('riviera', layer(), { level: 'full', rnd: seeded(5) })
    const drawn = scene.fire()
    expect(drawn).toBeGreaterThan(55)
    expect(drawn).toBeLessThanOrEqual(70)
    expect(scene.pools[0]!.peak).toBeLessThanOrEqual(70)
    const sprayed = animations.started.filter(
      (a) => a.keyframes.length === 4 && a.keyframes[1]!.offset === 0.3,
    )
    expect(sprayed).toHaveLength(50)
    sprayed.forEach((a) => {
      const y = Number(/, (-?[\d.]+)px, 0\)/.exec(String(a.keyframes[0]!['transform']))?.[1])
      expect(y).toBeGreaterThan(720 * 0.88)
    })
  })

  it('draws no flare at half and halves the spray', () => {
    const scene = createBurstScene('riviera', layer(), { level: 'half', rnd: seeded(5) })
    scene.fire()
    expect(animations.started.filter((a) => a.timing.duration === 2200)).toHaveLength(0)
    expect(animations.started.filter((a) => a.keyframes[1]?.offset === 0.3)).toHaveLength(25)
  })
})

describe('the riviera wall, on every level', () => {
  useFakeAnimate()
  const total = (c: Record<string, number>): number => Object.values(c).reduce((a, b) => a + b, 0)

  it.each(['full', 'half'] as const)('stays within its caps at %s', (level) => {
    const scene = createAmbientScene('riviera', layer(), { level, rnd: seeded(9) })
    scene.pools.forEach((p) => expect(p.live).toBeLessThanOrEqual(p.cap))
    const declared = total(AMBIANCES['riviera'].ambient)
    expect(scene.pools.reduce((a, p) => a + p.cap, 0)).toBeLessThanOrEqual(
      level === 'full' ? declared : Math.ceil(declared / 2) + scene.pools.length,
    )
    scene.stop()
  })

  it('draws a still decor at static, and nothing at off', () => {
    const still = createAmbientScene('riviera', layer(), { level: 'static', rnd: seeded(9) })
    expect(still.pools.reduce((a, p) => a + p.live, 0)).toBeGreaterThan(0)
    const root = layer()
    createAmbientScene('riviera', root, { level: 'off' })
    expect(root.children).toHaveLength(0)
    const burst = createBurstScene('riviera', root, { level: 'static' })
    expect(burst.fire()).toBe(0)
  })

  it.each(['full', 'half'] as const)('plays a burst inside its cap at %s', (level) => {
    const scene = createBurstScene('riviera', layer(), { level, rnd: seeded(9) })
    expect(scene.fire()).toBeGreaterThan(0)
    expect(scene.pools[0]!.peak).toBeLessThanOrEqual(scene.pools[0]!.cap)
  })
})
