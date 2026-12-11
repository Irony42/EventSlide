import { afterEach, describe, expect, it, vi } from 'vitest'
import { useFakeAnimate } from '../../../testing/fakeAnimate'
import { seeded } from '../particles'
import { createAmbientScene, createBurstScene } from '../scenes'
import { sortilegeFx } from './sortilege'

const layer = (): HTMLElement => document.createElement('div')

describe('the Sortilège wall', () => {
  const animations = useFakeAnimate()
  afterEach(() => vi.useRealTimers())

  it('draws 4 mists, 16 fireflies, 5 pumpkin glows and the moon halo at full', () => {
    const scene = createAmbientScene('sortilege', layer(), { level: 'full', rnd: seeded(4) })
    const by = Object.fromEntries(
      scene.pools.map((p, i) => [['fireflies', 'moon', 'mist', 'glows', 'bats'][i], p.live]),
    )
    expect(by).toEqual({ fireflies: 16, moon: 1, mist: 4, glows: 5, bats: 0 })
  })

  it('drops mist, glows and the moon at half and keeps half the fireflies', () => {
    const scene = createAmbientScene('sortilege', layer(), { level: 'half', rnd: seeded(4) })
    expect(scene.pools).toHaveLength(1)
    expect(scene.pools[0]!.live).toBe(8)
  })

  it('lights the fireflies still at static, with no animation and no bat', () => {
    vi.useFakeTimers()
    const before = animations.started.length
    const scene = createAmbientScene('sortilege', layer(), { level: 'static', rnd: seeded(2) })
    vi.advanceTimersByTime(60_000)
    expect(animations.started.length).toBe(before)
    expect(scene.pools[0]!.live).toBeGreaterThan(0)
  })

  it('sends one flapping bat across every 13 to 21 s', () => {
    vi.useFakeTimers()
    createAmbientScene('sortilege', layer(), { level: 'full', rnd: seeded(9) })
    const before = animations.started.length
    vi.advanceTimersByTime(12_900)
    expect(animations.started.length).toBe(before)
    vi.advanceTimersByTime(8_200)
    expect(animations.started.length).toBe(before + 1)
    const bat = animations.started.at(-1)!
    const scales = new Set(
      bat.keyframes.map((k) => String(k['transform']).match(/scale\(1, ([\d.]+)\)/)?.[1]),
    )
    expect(scales).toEqual(new Set(['1', '0.45']))
    expect(bat.keyframes[0]!['opacity']).toBe(0)
  })

  it('keeps the burst within 56 nodes: 44 embers, a ring, 3 bats, 2 mist puffs, a spider', () => {
    const scene = createBurstScene('sortilege', layer(), { level: 'full', rnd: seeded(3) })
    expect(scene.fire({ x0: 0.2, x1: 0.8, y0: 0.2, y1: 0.6 })).toBe(44 + 1 + 3 + 2 + 1)
    expect(scene.pools[0]!.peak).toBeLessThanOrEqual(sortilegeFx.burst)
  })

  it('lowers the spider on its thread, then pulls it back up', () => {
    const root = layer()
    const scene = createBurstScene('sortilege', root, { level: 'full', rnd: seeded(3) })
    scene.fire({ x0: 0.2, x1: 0.8, y0: 0.2, y1: 0.6 })
    const spider = animations.started.at(-1)!
    const ys = spider.keyframes.map((k) =>
      Number(String(k['transform']).match(/, (-?[\d.]+)px, 0\)/)?.[1]),
    )
    expect(ys[0]).toBeLessThan(0)
    expect(Math.max(...ys)).toBe(ys[2])
    expect(ys.at(-1)).toBeLessThan(0)
    expect(root.querySelector('svg')).not.toBeNull()
  })

  it('skips the mist puffs at half', () => {
    const half = createBurstScene('sortilege', layer(), { level: 'half', rnd: seeded(3) })
    expect(half.fire()).toBe(22 + 1 + 2 + 1)
  })

  it('draws nothing at off and keeps the static garland (no opt-in)', () => {
    const root = layer()
    createAmbientScene('sortilege', root, { level: 'off' })
    expect(root.children).toHaveLength(0)
    expect('hidesStaticGarland' in sortilegeFx).toBe(false)
  })
})

describe('the Sortilège top string and foot rule', () => {
  const animations = useFakeAnimate()
  const strips = (root: HTMLElement): SVGSVGElement[] => [...root.querySelectorAll('svg')]

  it('hangs one string of 14 lanterns and 7 bats, and a foot rule of 11 crescents, painted by tokens', () => {
    const root = layer()
    createAmbientScene('sortilege', root, { level: 'full', rnd: seeded(4) })
    const [top, foot] = strips(root)
    expect(strips(root)).toHaveLength(2)
    const lanterns = [...top!.querySelectorAll('rect')].filter(
      (r) => r.style.fill === 'var(--fx-sortilege-lantern)',
    )
    expect(lanterns).toHaveLength(14)
    expect(top!.querySelectorAll('circle')).toHaveLength(14)
    expect(
      [...top!.querySelectorAll('path')].filter((p) => p.style.fill === 'var(--fx-sortilege-mist)'),
    ).toHaveLength(7)
    expect(foot!.querySelectorAll('path')).toHaveLength(22)
    for (const node of root.querySelectorAll<SVGElement>('svg *')) {
      expect(node.style.fill).toMatch(/^(none|var\(--fx-sortilege-[a-z-]+\))$/)
      if (node.style.stroke !== '') expect(node.style.stroke).toMatch(/^var\(--fx-sortilege-/)
    }
  })

  it('keeps the strips at half and at static, without the lanterns glow at half, and animates nothing in them', () => {
    const half = layer()
    createAmbientScene('sortilege', half, { level: 'half', rnd: seeded(4) })
    expect(strips(half)).toHaveLength(2)
    expect(strips(half)[0]!.querySelectorAll('circle')).toHaveLength(0)
    const before = animations.started.length
    const still = layer()
    createAmbientScene('sortilege', still, { level: 'static', rnd: seeded(4) })
    expect(strips(still)).toHaveLength(2)
    expect(strips(still)[0]!.querySelectorAll('circle')).toHaveLength(14)
    expect(animations.started).toHaveLength(before)
  })

  it('takes the strips away at stop', () => {
    const root = layer()
    const scene = createAmbientScene('sortilege', root, { level: 'full', rnd: seeded(4) })
    scene.stop()
    expect(root.children).toHaveLength(0)
  })
})
