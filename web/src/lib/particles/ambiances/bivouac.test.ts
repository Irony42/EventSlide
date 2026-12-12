import { afterEach, describe, expect, it, vi } from 'vitest'
import { useFakeAnimate } from '../../../testing/fakeAnimate'
import { seeded } from '../particles'
import { createAmbientScene, createBurstScene } from '../scenes'
import { bivouacFx } from './bivouac'

const layer = (): HTMLElement => document.createElement('div')
const live = (pools: readonly { live: number }[]): number => pools.reduce((s, p) => s + p.live, 0)

describe('the Bivouac wall', () => {
  const animations = useFakeAnimate()
  afterEach(() => vi.useRealTimers())

  it('fills every family up to its cap at full and half the caps at half', () => {
    const full = createAmbientScene('bivouac', layer(), { level: 'full', rnd: seeded(4) })
    full.pools.slice(0, -1).forEach((pool) => expect(pool.live).toBe(pool.cap))
    const half = createAmbientScene('bivouac', layer(), { level: 'half', rnd: seeded(4) })
    half.pools.forEach((pool) => expect(pool.live).toBeLessThanOrEqual(pool.cap))
    expect(live(half.pools)).toBeLessThan(live(full.pools) / 1.7)
  })

  it('draws the fire glow and the smoke at full only, never at half or static', () => {
    const count = (level: 'full' | 'half' | 'static'): number =>
      createAmbientScene('bivouac', layer(), { level, rnd: seeded(2) }).pools.length
    expect(count('full')).toBeGreaterThan(count('half'))
    expect(count('half')).toBe(count('static'))
  })

  it('sets a still sky, lit coals and embers at static, with nothing animating', () => {
    const before = animations.started.length
    const scene = createAmbientScene('bivouac', layer(), { level: 'static', rnd: seeded(2) })
    expect(animations.started.length).toBe(before)
    expect(live(scene.pools)).toBeGreaterThan(20)
  })

  it('sends a shooting star every 13 to 21 s, one at a time', () => {
    vi.useFakeTimers()
    const scene = createAmbientScene('bivouac', layer(), { level: 'full', rnd: seeded(9) })
    const before = animations.started.length
    vi.advanceTimersByTime(12_900)
    expect(animations.started.length).toBe(before)
    vi.advanceTimersByTime(8_200)
    expect(animations.started.length).toBe(before + 1)
    const sky = scene.pools[scene.pools.length - 1]!
    vi.advanceTimersByTime(120_000)
    expect(sky.peak).toBe(1)
  })

  it('keeps the burst within 76 nodes, rising from the foot of the frame', () => {
    const scene = createBurstScene('bivouac', layer(), { level: 'full', rnd: seeded(3) })
    const area = { x0: 0.2, x1: 0.8, y0: 0.2, y1: 0.6 }
    const drawn = scene.fire(area)
    expect(drawn).toBeGreaterThan(60)
    expect(scene.pools[0]!.peak).toBeLessThanOrEqual(bivouacFx.burst)
    // From the foot: each spark of the first wave starts in the lowest third of the area (inside it, so
    // a streak's tail does not hang under the photograph onto its caption) and rises.
    const firstLifts = animations.started.slice(0, 22)
    firstLifts.forEach((a) => {
      const y = (k: Keyframe): number =>
        Number(/, (-?[\d.]+)px, 0\)/.exec(String(k['transform']))?.[1])
      expect(y(a.keyframes[0]!)).toBeGreaterThanOrEqual((0.6 - 0.4 / 3) * 720)
      expect(y(a.keyframes[0]!)).toBeLessThanOrEqual(0.6 * 720)
      expect(y(a.keyframes[a.keyframes.length - 1]!)).toBeLessThan(y(a.keyframes[0]!))
    })
  })

  it('halves the burst at half and draws the two flares at full only', () => {
    const full = createBurstScene('bivouac', layer(), { level: 'full', rnd: seeded(3) })
    const half = createBurstScene('bivouac', layer(), { level: 'half', rnd: seeded(3) })
    const f = full.fire()
    const seen = animations.started.length
    const h = half.fire()
    expect(h).toBeLessThanOrEqual(half.pools[0]!.cap)
    expect(h).toBeLessThan(f)
    expect(h).toBeGreaterThan(20)
    // Every kind survives at half (the second wave of streaks and the glints), not just the first draws.
    expect(
      animations.started.slice(seen).filter((a) => a.timing.duration === 800).length,
    ).toBeGreaterThan(0)
  })

  it('draws nothing at off, and no burst at static', () => {
    const root = layer()
    createAmbientScene('bivouac', root, { level: 'off' })
    expect(root.children).toHaveLength(0)
    expect(createBurstScene('bivouac', layer(), { level: 'static' }).fire()).toBe(0)
  })

  it('does not hide the static garland (the mock-up draws none)', () => {
    expect('hidesStaticGarland' in bivouacFx).toBe(false)
  })
})
