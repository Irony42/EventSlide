import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useFakeAnimate } from '../../testing/fakeAnimate'
import { FX_AMBIANCES, GUEST_SHARE, seeded, type FxAmbiance, type FxLevel } from './particles'
import {
  AMBIENT_CAPS,
  BURST_CAPS,
  createAmbientScene,
  createBurstScene,
  firework,
  stageOf,
} from './scenes'
import { createPool } from './particles'
import { buildBurstScene } from './buildScene'
import { AMBIANCES } from './ambiances'
import { minuitFx } from './ambiances/minuit'
import type { AmbianceFx } from './ambiances/types'

// A scene left running draws again on a timer: on the real clock, that could be after jsdom is gone.
beforeEach(() => void vi.useFakeTimers())

const layer = (): HTMLElement => document.createElement('div')

const sumCaps = (caps: Record<string, number>): number =>
  Object.values(caps).reduce((a, b) => a + b, 0)

describe('the ambient scenes', () => {
  const animations = useFakeAnimate()

  it.each(FX_AMBIANCES)('%s fills its layer and never holds more than its caps', (ambiance) => {
    const root = layer()
    const scene = createAmbientScene(ambiance, root, { level: 'full', rnd: seeded(3) })

    const total = scene.pools.reduce((sum, pool) => sum + pool.live, 0)
    expect(total).toBeGreaterThan(5)
    expect(total).toBeLessThanOrEqual(sumCaps(AMBIENT_CAPS[ambiance]))
    scene.pools.forEach((pool) => expect(pool.live).toBeLessThanOrEqual(pool.cap))
    // The Veillée string also draws its wire: a decor, not a particle.
    expect(root.children.length).toBeGreaterThanOrEqual(total)
    scene.stop()
    expect(root.children).toHaveLength(0)
  })

  it('animates nothing but transform and opacity', () => {
    FX_AMBIANCES.forEach((ambiance) => {
      createAmbientScene(ambiance, layer(), { level: 'full', rnd: seeded(5) })
    })
    const properties = new Set(
      animations.started.flatMap((a) =>
        a.keyframes.flatMap((k) => Object.keys(k).filter((key) => key !== 'offset')),
      ),
    )

    expect([...properties].sort()).toEqual(['opacity', 'transform'])
  })

  it('gives a phone a third of the caps', () => {
    const full = createAmbientScene('flocons', layer(), { level: 'full', rnd: seeded(1) })
    const phone = createAmbientScene('flocons', layer(), {
      level: 'full',
      share: GUEST_SHARE,
      rnd: seeded(1),
    })

    expect(full.pools[0]!.cap).toBe(AMBIENT_CAPS.flocons.snow)
    expect(phone.pools[0]!.cap).toBeLessThanOrEqual(Math.ceil(full.pools[0]!.cap / 3))
  })

  it.each(FX_AMBIANCES)('%s moves nothing under reduced motion or the cut rung (static)', (a) => {
    const before = animations.started.length
    const root = layer()
    const scene = createAmbientScene(a, root, { level: 'static', rnd: seeded(2) })

    expect(animations.started.length).toBe(before)
    // A still decor may stay.
    expect(scene.pools.reduce((sum, pool) => sum + pool.live, 0)).toBeGreaterThan(0)
    scene.stop()
  })

  it.each(FX_AMBIANCES)('%s draws nothing at all when off', (a) => {
    const root = layer()
    const scene = createAmbientScene(a, root, { level: 'off' })

    expect(root.children).toHaveLength(0)
    expect(scene.pools.every((pool) => pool.cap === 0)).toBe(true)
  })

  it('launches a back firework every 8 to 14 s in minuit, never more than two alive', () => {
    const root = layer()
    const scene = createAmbientScene('minuit', root, { level: 'full', rnd: seeded(9) })
    const sky = scene.pools[1]!
    const starsOnly = animations.started.length

    vi.advanceTimersByTime(14_001)
    expect(animations.started.length).toBeGreaterThan(starsOnly)
    // 120 s of nothing finishing: the cap is what stops a third firework.
    vi.advanceTimersByTime(120_000)
    expect(sky.peak).toBeLessThanOrEqual(AMBIENT_CAPS.minuit.sky)
    scene.stop()
  })

  it('stops spawning while paused (a hidden tab) and pauses what is live', () => {
    const scene = createAmbientScene('minuit', layer(), { level: 'full', rnd: seeded(4) })
    scene.pause()
    const count = animations.started.length
    vi.advanceTimersByTime(60_000)

    expect(animations.started.length).toBe(count)
    expect(animations.started.every((a) => a.paused)).toBe(true)
    scene.resume()
    expect(animations.started.every((a) => !a.paused)).toBe(true)
    scene.stop()
  })
})

describe('the arrival bursts', () => {
  const animations = useFakeAnimate()

  it.each(FX_AMBIANCES)('%s draws a burst and stays within its front cap', (ambiance) => {
    const root = layer()
    const scene = createBurstScene(ambiance, root, { level: 'full', rnd: seeded(11) })

    expect(scene.fire()).toBeGreaterThan(0)
    expect(scene.pools[0]!.peak).toBeLessThanOrEqual(BURST_CAPS[ambiance])
    // Fired again at once (the throttle is the layer's): the cap still holds.
    scene.fire()
    scene.fire()
    expect(scene.pools[0]!.peak).toBeLessThanOrEqual(BURST_CAPS[ambiance])
  })

  it.each<[FxLevel]>([['static'], ['off']])('plays nothing at level %s', (level) => {
    const root = layer()
    const scene = createBurstScene('minuit', root, { level, rnd: seeded(1) })

    expect(scene.fire()).toBe(0)
    expect(root.children).toHaveLength(0)
  })

  it('draws the wash, the sheen band and the light bloom at full', () => {
    const lengths = (fx: AmbianceFx, duration: number): number => {
      animations.started.length = 0
      buildBurstScene(fx, layer(), { level: 'full', rnd: seeded(5) }).fire()
      return animations.started.filter((a) => a.timing.duration === duration).length
    }

    // minuit: the full-layer wash of gold. Read on the bare burst: the registry's confinement
    // refuses a wash (it has no pixel size), so only the unwrapped entry shows it.
    expect(lengths(minuitFx, 1400)).toBe(1)
    // champagne: the sheen band is one node of the rush.
    expect(lengths(AMBIANCES.champagne, 1500)).toBe(1)
    // veillee: the gold bloom that opens behind the star.
    expect(lengths(AMBIANCES.veillee, 1600)).toBe(1)
  })

  it('places a Veillée burst on the photo area, away from the top strip', () => {
    const scene = createBurstScene('veillee', layer(), { level: 'full', rnd: seeded(2) })

    expect(scene.fire({ x0: 0.4, x1: 0.6, y0: 0.4, y1: 0.6 })).toBeGreaterThan(0)
  })
})

describe('firework', () => {
  useFakeAnimate()

  it('draws a rocket, a flash and its sparks, and fewer when the pool is short', () => {
    const root = layer()
    const stage = stageOf(root, seeded(1))
    const roomy = createPool(root, 40)
    expect(firework(roomy, stage, { x: 100, y: 100 })).toBe(22)

    const tight = createPool(root, 12)
    expect(firework(tight, stage, { x: 100, y: 100 })).toBe(12)
    const tiny = createPool(root, 6)
    expect(firework(tiny, stage, { x: 100, y: 100 })).toBe(0)
  })
})

describe('every scene is typed for the thirteen ambiances', () => {
  it('has a cap row for each', () => {
    const rows: readonly FxAmbiance[] = Object.keys(AMBIENT_CAPS) as FxAmbiance[]
    expect([...rows].sort()).toEqual([...FX_AMBIANCES].sort())
    expect(Object.keys(BURST_CAPS).sort()).toEqual([...FX_AMBIANCES].sort())
  })
})
