import { describe, expect, it, vi } from 'vitest'
import { useFakeAnimate } from '../../../testing/fakeAnimate'
import { seeded } from '../particles'
import { createAmbientScene, createBurstScene } from '../scenes'
import { AMBIANCES, hidesStaticGarland } from '.'

const layer = (): HTMLElement => document.createElement('div')
const live = (pools: readonly { live: number }[]): number => pools.reduce((a, p) => a + p.live, 0)
const px = (node: Element): number =>
  Number(/translate3d\((-?[\d.]+)px/.exec((node as HTMLElement).style.transform)?.[1] ?? NaN)

describe('the Guinguette wall', () => {
  const animations = useFakeAnimate()

  it('hangs ONE festoon: 22 bulbs, evenly spaced on a single wire (spread over the whole wire when fewer), removed at stop', () => {
    const root = layer()
    const scene = createAmbientScene('guinguette', root, { level: 'full', rnd: seeded(3) })
    const bulbs = scene.pools[0]!
    expect(bulbs.cap).toBe(22)
    expect(bulbs.live).toBe(22)
    expect(root.querySelectorAll('svg')).toHaveLength(1)
    expect(root.querySelectorAll('svg path')).toHaveLength(1)
    // Evenly spaced: lay the bulbs out at static, where the transform holds their place.
    const still = layer()
    createAmbientScene('guinguette', still, { level: 'static', rnd: seeded(3) })
    const xs = [...still.querySelectorAll('i')]
      .filter((n) => n.style.borderRadius !== '50%')
      .map(px)
      .sort((a, b) => a - b)
    expect(xs).toHaveLength(11)
    expect(xs[0]).toBeGreaterThan(40)
    expect(xs[10]).toBeGreaterThan(1280 - 140)
    const gaps = xs.slice(1).map((x, i) => x - xs[i]!)
    gaps.forEach((gap) => expect(gap).toBeCloseTo(gaps[0]!, 0))
    scene.stop()
    expect(root.children).toHaveLength(0)
  })

  it('opts in to hiding the static garland, as the only fx key of the nine that draws one', () => {
    expect(AMBIANCES.guinguette.hidesStaticGarland).toBe(true)
    expect(hidesStaticGarland('guinguette')).toBe(true)
  })

  it('lets 14 fireflies blink and drift, none at static', () => {
    const full = createAmbientScene('guinguette', layer(), { level: 'full', rnd: seeded(3) })
    expect(full.pools[1]!.cap).toBe(14)
    expect(full.pools[1]!.live).toBe(14)
    const still = createAmbientScene('guinguette', layer(), { level: 'static', rnd: seeded(3) })
    expect(still.pools[1]!.live).toBe(0)
  })

  it('drops the glow, the halos of the bulbs and half the fireflies at half', () => {
    const half = createAmbientScene('guinguette', layer(), { level: 'half', rnd: seeded(3) })
    expect(half.pools[1]!.cap).toBe(7)
    expect(half.pools).toHaveLength(2)
    const root = layer()
    createAmbientScene('guinguette', root, { level: 'half', rnd: seeded(3) })
    const halos = [...root.querySelectorAll('i')].filter((n) => n.style.boxShadow !== 'none')
    // No bulb keeps its halo; the only boxShadow left would be a bulb that forgot to drop it.
    expect(halos.filter((n) => n.style.boxShadow !== '')).toHaveLength(0)
    const full = createAmbientScene('guinguette', layer(), { level: 'full', rnd: seeded(3) })
    expect(full.pools.map((p) => p.cap)).toContain(1)
  })

  it('runs a wave of light along the 22 bulbs every 14 to 22 s, at full only', () => {
    vi.useFakeTimers()
    const full = createAmbientScene('guinguette', layer(), { level: 'full', rnd: seeded(3) })
    const waves = full.pools[full.pools.length - 1]!
    expect(waves.cap).toBe(22)
    expect(waves.live).toBe(0)
    vi.advanceTimersByTime(13900)
    expect(waves.live).toBe(0)
    vi.advanceTimersByTime(8200)
    expect(waves.live).toBe(22)
    full.stop()
    const half = createAmbientScene('guinguette', layer(), { level: 'half', rnd: seeded(3) })
    vi.advanceTimersByTime(60000)
    expect(live(half.pools.slice(2))).toBe(0)
    expect(half.pools).toHaveLength(2)
  })

  it('arrives with a wave, two cannons from the bottom corners and a rain from the top', () => {
    const root = layer()
    const scene = createBurstScene('guinguette', root, { level: 'full', rnd: seeded(5) })
    const drawn = scene.fire()
    expect(drawn).toBeGreaterThan(60)
    expect(drawn).toBeLessThanOrEqual(80)
    const firsts = animations.started
      .filter((a) => typeof a.timing.delay === 'number' && a.keyframes.length === 4)
      .map((a) => String(a.keyframes[0]!['transform']))
    const lefts = firsts.filter((t) => /translate3d\(20\.0px, 7[0-9.]+px/.test(t))
    const rights = firsts.filter((t) => /translate3d\(1260\.0px, 7[0-9.]+px/.test(t))
    expect(lefts).toHaveLength(12)
    expect(rights).toHaveLength(12)
    const rain = animations.started.filter(
      (a) => a.keyframes.length === 3 && String(a.keyframes[0]!['transform']).includes(', -30.0px'),
    )
    expect(rain).toHaveLength(12)
  })

  it('halves its burst at half and skips the wave of light', () => {
    const scene = createBurstScene('guinguette', layer(), { level: 'half', rnd: seeded(5) })
    expect(scene.fire()).toBeGreaterThan(0)
    expect(scene.pools[0]!.peak).toBeLessThanOrEqual(40)
    expect(animations.started.filter((a) => a.timing.duration === 820)).toHaveLength(0)
  })
})

describe('the guinguette wall, on every level', () => {
  useFakeAnimate()
  const total = (c: Record<string, number>): number => Object.values(c).reduce((a, b) => a + b, 0)

  it.each(['full', 'half'] as const)('stays within its caps at %s', (level) => {
    const scene = createAmbientScene('guinguette', layer(), { level, rnd: seeded(9) })
    scene.pools.forEach((p) => expect(p.live).toBeLessThanOrEqual(p.cap))
    const declared = total(AMBIANCES['guinguette'].ambient)
    expect(scene.pools.reduce((a, p) => a + p.cap, 0)).toBeLessThanOrEqual(
      level === 'full' ? declared : Math.ceil(declared / 2) + scene.pools.length,
    )
    scene.stop()
  })

  it('draws a still decor at static, and nothing at off', () => {
    const still = createAmbientScene('guinguette', layer(), { level: 'static', rnd: seeded(9) })
    expect(still.pools.reduce((a, p) => a + p.live, 0)).toBeGreaterThan(0)
    const root = layer()
    createAmbientScene('guinguette', root, { level: 'off' })
    expect(root.children).toHaveLength(0)
    const burst = createBurstScene('guinguette', root, { level: 'static' })
    expect(burst.fire()).toBe(0)
  })

  it.each(['full', 'half'] as const)('plays a burst inside its cap at %s', (level) => {
    const scene = createBurstScene('guinguette', layer(), { level, rnd: seeded(9) })
    expect(scene.fire()).toBeGreaterThan(0)
    expect(scene.pools[0]!.peak).toBeLessThanOrEqual(scene.pools[0]!.cap)
  })
})
