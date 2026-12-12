import { describe, expect, it, vi } from 'vitest'
import { useFakeAnimate } from '../../../testing/fakeAnimate'
import { seeded } from '../particles'
import { createAmbientScene, createBurstScene } from '../scenes'
import { AMBIANCES, hidesStaticGarland } from '.'

const layer = (): HTMLElement => document.createElement('div')

describe('the Champs d’or wall', () => {
  const animations = useFakeAnimate()

  it('lays three rows of grass at the foot, none taller than 10 % of the height', () => {
    const root = layer()
    const scene = createAmbientScene('champs', root, { level: 'full', rnd: seeded(3) })
    const grass = scene.pools[0]!
    expect([grass.cap, grass.live]).toEqual([3, 3])
    const rows = [...root.children].filter(
      (n) => (n as HTMLElement).style.transformOrigin === '50% 100%',
    )
    expect(rows).toHaveLength(3)
    rows.forEach((n) => {
      const height = parseFloat((n as HTMLElement).style.height)
      expect(height).toBeLessThanOrEqual(720 * 0.1)
    })
    expect(
      rows.map((n) => parseFloat((n as HTMLElement).style.height)).sort((a, b) => a - b),
    ).toEqual([42, 56, 72])
  })

  it('sways the three rows on three different rhythms', () => {
    createAmbientScene('champs', layer(), { level: 'full', rnd: seeded(3) })
    const sways = animations.started.filter((a) =>
      String(a.keyframes[0]!['transform']).includes('skewX'),
    )
    expect(new Set(sways.map((a) => a.timing.duration)).size).toBe(3)
  })

  it('breathes three sun rays, 16 grains of pollen and 8 seeds; the seeds cross in 35 to 60 s', () => {
    const scene = createAmbientScene('champs', layer(), { level: 'full', rnd: seeded(3) })
    const [, pollen, seeds, rays] = scene.pools
    expect([pollen!.live, seeds!.live, rays!.live]).toEqual([16, 8, 3])
    const crossings = animations.started.filter(
      (a) => (a.timing.duration as number) >= 35000 && (a.timing.duration as number) <= 60000,
    )
    expect(crossings).toHaveLength(8)
  })

  it('bows the grass once every 14 to 22 s, on top of its sway', () => {
    vi.useFakeTimers()
    createAmbientScene('champs', layer(), { level: 'full', rnd: seeded(3) })
    const bows = (): number => animations.started.filter((a) => a.timing.duration === 2800).length
    vi.advanceTimersByTime(13900)
    expect(bows()).toBe(0)
    vi.advanceTimersByTime(8200)
    expect(bows()).toBe(3)
    expect(
      animations.started
        .filter((a) => a.timing.duration === 2800)
        .every((a) => (a.timing as { composite?: string }).composite === 'add'),
    ).toBe(true)
  })

  it('keeps the grass still, with no seed and no ray moving, at static', () => {
    vi.useFakeTimers()
    const before = animations.started.length
    const scene = createAmbientScene('champs', layer(), { level: 'static', rnd: seeded(3) })
    vi.advanceTimersByTime(60000)
    expect(animations.started.length).toBe(before)
    expect(scene.pools[0]!.live).toBeGreaterThan(0)
    expect(scene.pools[2]!.live).toBe(0)
  })

  it('drops the warm glow at half, and loses the back row of grass', () => {
    const full = createAmbientScene('champs', layer(), { level: 'full', rnd: seeded(3) })
    const half = createAmbientScene('champs', layer(), { level: 'half', rnd: seeded(3) })
    expect(full.pools).toHaveLength(5)
    expect(half.pools).toHaveLength(4)
    expect(half.pools[0]!.live).toBe(2)
    expect(half.pools[3]!.cap).toBe(2)
  })

  it('does not hide the static garland: it draws none', () => {
    expect(hidesStaticGarland('champs')).toBe(false)
  })

  it('arrives as a gust of 22 seeds and 24 grains of pollen, a band of light and a crown', () => {
    const root = layer()
    const scene = createBurstScene('champs', root, { level: 'full', rnd: seeded(5) })
    const drawn = scene.fire()
    expect(drawn).toBe(22 + 24 + 1 + 14)
    expect(scene.pools[0]!.peak).toBeLessThanOrEqual(80)
    // The gust carries from left to right across the photograph that arrived (the default area,
    // 15 % to 85 % of the width), not across the wall: it crossed the neighbouring tiles and the caption.
    const paths = animations.started.filter((a) => a.keyframes.length === 11)
    expect(paths).toHaveLength(46)
    paths.forEach((a) => {
      const x = (k: Keyframe): number =>
        Number(/translate3d\((-?[\d.]+)px/.exec(String(k['transform']))?.[1])
      const [x0, x1] = [x(a.keyframes[0]!), x(a.keyframes[10]!)]
      expect(x0).toBeGreaterThanOrEqual(0.15 * 1280)
      expect(x1).toBeLessThanOrEqual(0.85 * 1280)
      expect(x1 - x0).toBeGreaterThan(0.4 * 0.7 * 1280 - 1)
    })
  })

  it('lights the arrival with a round pool of light, never a straight-edged band (art review 12/12)', () => {
    const root = layer()
    createBurstScene('champs', root, { level: 'full', rnd: seeded(5) }).fire()
    // A band with a straight edge crossed the first tiles as a hard wedge: whatever is wider than a
    // tenth of the wall in the burst must be a disc.
    const broad = [...root.children].filter((n) => parseFloat((n as HTMLElement).style.width) > 128)
    expect(broad.length).toBeGreaterThan(0)
    broad.forEach((n) => expect((n as HTMLElement).style.borderRadius).toBe('50%'))
  })

  it('halves the gust at half', () => {
    const scene = createBurstScene('champs', layer(), { level: 'half', rnd: seeded(5) })
    expect(scene.fire()).toBe(11 + 12 + 1 + 7)
  })
})

describe('the champs wall, on every level', () => {
  useFakeAnimate()
  const total = (c: Record<string, number>): number => Object.values(c).reduce((a, b) => a + b, 0)

  it.each(['full', 'half'] as const)('stays within its caps at %s', (level) => {
    const scene = createAmbientScene('champs', layer(), { level, rnd: seeded(9) })
    scene.pools.forEach((p) => expect(p.live).toBeLessThanOrEqual(p.cap))
    const declared = total(AMBIANCES['champs'].ambient)
    expect(scene.pools.reduce((a, p) => a + p.cap, 0)).toBeLessThanOrEqual(
      level === 'full' ? declared : Math.ceil(declared / 2) + scene.pools.length,
    )
    scene.stop()
  })

  it('draws a still decor at static, and nothing at off', () => {
    const still = createAmbientScene('champs', layer(), { level: 'static', rnd: seeded(9) })
    expect(still.pools.reduce((a, p) => a + p.live, 0)).toBeGreaterThan(0)
    const root = layer()
    createAmbientScene('champs', root, { level: 'off' })
    expect(root.children).toHaveLength(0)
    const burst = createBurstScene('champs', root, { level: 'static' })
    expect(burst.fire()).toBe(0)
  })

  it.each(['full', 'half'] as const)('plays a burst inside its cap at %s', (level) => {
    const scene = createBurstScene('champs', layer(), { level, rnd: seeded(9) })
    expect(scene.fire()).toBeGreaterThan(0)
    expect(scene.pools[0]!.peak).toBeLessThanOrEqual(scene.pools[0]!.cap)
  })
})
