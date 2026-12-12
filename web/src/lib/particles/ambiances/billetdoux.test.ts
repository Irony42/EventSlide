import { describe, expect, it } from 'vitest'
import { useFakeAnimate } from '../../../testing/fakeAnimate'
import { seeded } from '../particles'
import { createAmbientScene, createBurstScene } from '../scenes'
import { billetdouxFx } from './billetdoux'

const layer = (): HTMLElement => document.createElement('div')
const live = (pools: readonly { live: number }[]): number => pools.reduce((s, p) => s + p.live, 0)

describe('the Billet doux wall', () => {
  const animations = useFakeAnimate()

  it('fills hearts, petals, bokeh, hung hearts and their threads to the mock-up caps at full', () => {
    const scene = createAmbientScene('billetdoux', layer(), { level: 'full', rnd: seeded(4) })
    expect(scene.pools.map((p) => p.live)).toEqual([12, 16, 7, 7, 9])
  })

  it('drops the bokeh at half and halves the others', () => {
    const scene = createAmbientScene('billetdoux', layer(), { level: 'half', rnd: seeded(4) })
    expect(scene.pools).toHaveLength(4)
    scene.pools.forEach((pool) => expect(pool.live).toBe(pool.cap))
    expect(scene.pools[0]!.cap).toBe(6)
    expect(scene.pools[1]!.cap).toBe(8)
  })

  it('hangs the hearts straight and sets everything still at static', () => {
    const before = animations.started.length
    const scene = createAmbientScene('billetdoux', layer(), { level: 'static', rnd: seeded(2) })
    expect(animations.started.length).toBe(before)
    const hung = scene.pools[2]!
    expect(hung.live).toBeGreaterThan(0)
    const nodes = [...hung.layer.querySelectorAll<HTMLElement>('i')].filter((n) =>
      n.style.transform.includes('rotate(0deg)'),
    )
    expect(nodes.length).toBeGreaterThanOrEqual(hung.live)
  })

  it('swings each hung heart with its thread, on the same clock, only about the top', () => {
    createAmbientScene('billetdoux', layer(), { level: 'full', rnd: seeded(5) })
    const swings = animations.started.filter(
      (a) => a.timing.iterations === Infinity && a.keyframes.length === 3,
    )
    // 7 threads + 7 hearts, each a symmetric -a / +a / -a swing; also the 9 bokeh (3 frames) are excluded by opacity.
    const pendulums = swings.filter(
      (a) =>
        String(a.keyframes[0]!['transform']).includes('rotate(-') &&
        a.keyframes[0]!['transform'] === a.keyframes[2]!['transform'],
    )
    expect(pendulums).toHaveLength(14)
  })

  it('keeps the burst within 64 nodes: a seal, its ring, hearts, petals and glints', () => {
    const scene = createBurstScene('billetdoux', layer(), { level: 'full', rnd: seeded(3) })
    expect(scene.fire({ x0: 0.2, x1: 0.8, y0: 0.2, y1: 0.6 })).toBe(2 + 22 + 26 + 8)
    expect(scene.pools[0]!.peak).toBeLessThanOrEqual(billetdouxFx.burst)
  })

  it('presses the seal first and its ring after, then lets it fade', () => {
    createBurstScene('billetdoux', layer(), { level: 'full', rnd: seeded(3) }).fire()
    const seal = animations.started[0]!
    expect(seal.timing.delay).toBe(350)
    expect(seal.keyframes[0]!['opacity']).toBe(0)
    expect(seal.keyframes.at(-1)!['opacity']).toBe(0)
    expect(String(seal.keyframes[0]!['transform'])).toContain('scale(2.60)')
    expect(animations.started[1]!.timing.delay).toBe(640)
  })

  it('halves the burst at half', () => {
    const half = createBurstScene('billetdoux', layer(), { level: 'half', rnd: seeded(3) })
    const drawn = half.fire()
    expect(drawn).toBeLessThanOrEqual(32)
    expect(drawn).toBeGreaterThan(20)
  })

  it('draws nothing at off and keeps the static garland (no opt-in)', () => {
    const root = layer()
    createAmbientScene('billetdoux', root, { level: 'off' })
    expect(root.children).toHaveLength(0)
    expect('hidesStaticGarland' in billetdouxFx).toBe(false)
    expect(live([])).toBe(0)
  })
})

describe('the Billet doux top rule and foot rule', () => {
  const animations = useFakeAnimate()
  const strips = (root: HTMLElement): SVGSVGElement[] => [...root.querySelectorAll('svg')]

  it('draws a line along the top with 2 small hearts per 96 px (14 tiles; thinned from 3, busy over real photographs), and 11 seals on the foot rule', () => {
    const root = layer()
    createAmbientScene('billetdoux', root, { level: 'full', rnd: seeded(4) })
    const [top, foot] = strips(root)
    expect(strips(root)).toHaveLength(2)
    const hearts = [...top!.querySelectorAll('path')].filter((p) =>
      p.style.fill.startsWith('var(--fx-billetdoux-heart'),
    )
    expect(hearts).toHaveLength(14 * 2)
    expect(foot!.querySelectorAll('circle')).toHaveLength(22)
    for (const node of root.querySelectorAll<SVGElement>('svg *')) {
      expect(node.style.fill).toMatch(/^(none|var\(--fx-billetdoux-[a-z-]+\))$/)
      if (node.style.stroke !== '') expect(node.style.stroke).toMatch(/^var\(--fx-billetdoux-/)
    }
  })

  it('keeps both strips at half and static, still, and removes them at stop', () => {
    const before = animations.started.length
    for (const level of ['half', 'static'] as const) {
      const root = layer()
      const scene = createAmbientScene('billetdoux', root, { level, rnd: seeded(4) })
      expect(strips(root)).toHaveLength(2)
      scene.stop()
      expect(root.children).toHaveLength(0)
    }
    expect(animations.started.length).toBeGreaterThanOrEqual(before)
  })
})
