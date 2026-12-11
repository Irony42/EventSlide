import { describe, expect, it, vi } from 'vitest'
import { useFakeAnimate } from '../../../testing/fakeAnimate'
import { seeded } from '../particles'
import { createAmbientScene, createBurstScene } from '../scenes'

const layer = (): HTMLElement => document.createElement('div')

describe('the Noces wall', () => {
  const animations = useFakeAnimate()

  it('lets 14 petals tumble in 13 to 22 s', () => {
    const scene = createAmbientScene('noces', layer(), { level: 'full', rnd: seeded(8) })
    expect(scene.pools[0]!.live).toBe(14)
    const falls = animations.started.filter(
      (a) => a.timing.iterations === Infinity && (a.timing.duration as number) >= 13000,
    )
    expect(falls.length).toBeGreaterThanOrEqual(14)
    falls.slice(0, 14).forEach((a) => expect(a.timing.duration).toBeLessThanOrEqual(22000))
  })

  it('draws no bokeh and no gold glints at half', () => {
    const full = createAmbientScene('noces', layer(), { level: 'full', rnd: seeded(8) })
    const half = createAmbientScene('noces', layer(), { level: 'half', rnd: seeded(8) })
    expect(full.pools.map((p) => p.cap)).toEqual(expect.arrayContaining([10, 12]))
    expect(half.pools).toHaveLength(full.pools.length - 2)
  })

  it('sends eight more petals across the wall every 14 to 24 s', () => {
    vi.useFakeTimers()
    createAmbientScene('noces', layer(), { level: 'full', rnd: seeded(8) })
    const before = animations.started.length
    vi.advanceTimersByTime(13_999)
    expect(animations.started.length).toBe(before)
    vi.advanceTimersByTime(10_002)
    expect(animations.started.length - before).toBe(8)
    vi.useRealTimers()
  })

  it('keeps the arrival shower off the middle of the photo area', () => {
    const area = { x0: 0.2, x1: 0.8, y0: 0.2, y1: 0.6 }
    const scene = createBurstScene('noces', layer(), { level: 'full', rnd: seeded(2) })
    scene.fire(area)
    const showers = animations.started.filter((a) => a.timing.easing === 'ease-in')
    expect(showers.length).toBeGreaterThanOrEqual(20)
    const lo = (0.2 + 0.6 * 0.3) * 1280
    const hi = (0.2 + 0.6 * 0.7) * 1280
    showers.forEach((a) => {
      const x = Number(/translate3d\((-?[\d.]+)px/.exec(String(a.keyframes[0]!['transform']))![1])
      expect(x <= lo || x >= hi).toBe(true)
    })
  })

  it('lifts eight petals from the foot of the photo area', () => {
    createBurstScene('noces', layer(), { level: 'full', rnd: seeded(2) }).fire()
    expect(
      animations.started.filter(
        (a) => a.timing.easing === 'ease-out' && (a.timing.duration as number) >= 2200,
      ),
    ).toHaveLength(8)
  })
})
