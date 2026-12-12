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

  it('keeps the burst within 56 nodes: 24 small orbs, 8 wisps, 3 bats, 2 mist puffs, a spider and its thread', () => {
    const scene = createBurstScene('sortilege', layer(), { level: 'full', rnd: seeded(3) })
    expect(scene.fire({ x0: 0.2, x1: 0.8, y0: 0.2, y1: 0.6 })).toBe(24 + 8 + 3 + 2 + 2)
    expect(scene.pools[0]!.peak).toBeLessThanOrEqual(sortilegeFx.burst)
  })

  it("lowers the spider on its thread from the photo's top edge, then pulls it back up", () => {
    const root = layer()
    const scene = createBurstScene('sortilege', root, { level: 'full', rnd: seeded(3) })
    scene.fire({ x0: 0.2, x1: 0.8, y0: 0.2, y1: 0.6 })
    const [hair, spider] = animations.started.slice(-2)
    const y = (k: Keyframe): number =>
      Number(String(k['transform']).match(/, (-?[\d.]+)px, 0\)/)?.[1])
    const ys = spider!.keyframes.map(y)
    expect(Math.max(...ys)).toBe(ys[2])
    expect(ys[0]).toBeLessThan(ys[2]!)
    expect(ys.at(-1)).toBeLessThan(ys[2]!)
    // The thread hangs from the photo's top edge (never from the top of the wall, across the tile above)
    // and is paid out as far as the body goes.
    hair!.keyframes.forEach((k) => expect(y(k)).toBeCloseTo(0.2 * 720, 0))
    const depth = (k: Keyframe): number =>
      Number(String(k['transform']).match(/scale\(1, ([\d.]+)\)/)?.[1])
    expect(Math.max(...hair!.keyframes.map(depth))).toBe(depth(hair!.keyframes[2]!))
    expect(root.querySelector('svg')).not.toBeNull()
  })

  it('skips the mist puffs at half', () => {
    const half = createBurstScene('sortilege', layer(), { level: 'half', rnd: seeded(3) })
    expect(half.fire()).toBe(12 + 4 + 2 + 2)
  })

  it('flares its wisps on the edge of the photograph that arrived, small and filled', () => {
    const area = { x0: 0.2, x1: 0.8, y0: 0.2, y1: 0.6 }
    const animate = vi.spyOn(HTMLElement.prototype, 'animate')
    createBurstScene('sortilege', layer(), { level: 'full', rnd: seeded(3) }).fire(area)
    const wisps = animate.mock.calls.flatMap(([keyframes, timing], i) =>
      (timing as KeyframeAnimationOptions).delay !== undefined &&
      (keyframes as Keyframe[]).length === 4 &&
      (keyframes as Keyframe[])[1]!.offset === 0.25
        ? [{ keyframes: keyframes as Keyframe[], node: animate.mock.contexts[i] as HTMLElement }]
        : [],
    )
    expect(wisps).toHaveLength(8)
    const [cx, cy] = [0.5 * 1280, 0.4 * 720]
    wisps.forEach(({ keyframes, node }) => {
      expect(Number.parseFloat(node.style.width)).toBeLessThanOrEqual(30)
      expect(node.style.border).toBe('')
      const m = /translate3d\((-?[\d.]+)px, (-?[\d.]+)px/.exec(String(keyframes[0]!['transform']))
      // On a ring near the frame's edge (an ellipse of 94 % and 90 % of its half sides, each wisp drawn
      // whole inside the frame), not over its middle.
      const ex = (Number(m?.[1]) - cx) / (0.3 * 1280 * 0.94)
      const ey = (Number(m?.[2]) - cy) / (0.2 * 720 * 0.9)
      expect(Math.hypot(ex, ey)).toBeGreaterThan(0.8)
      expect(Math.hypot(ex, ey)).toBeLessThanOrEqual(1.01)
    })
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

  it('hangs one string of 14 lanterns and 7 bats, a foot rule of 11 crescents and three pumpkins, painted by tokens', () => {
    const root = layer()
    createAmbientScene('sortilege', root, { level: 'full', rnd: seeded(4) })
    const [top, foot, lanterns3] = strips(root)
    expect(strips(root)).toHaveLength(3)
    expect(lanterns3!.querySelectorAll('ellipse')).toHaveLength(3)
    const lanterns = [...top!.querySelectorAll('rect')].filter(
      (r) => r.style.fill === 'var(--fx-sortilege-lantern)',
    )
    expect(lanterns).toHaveLength(14)
    expect(top!.querySelectorAll('circle')).toHaveLength(14)
    expect(
      [...top!.querySelectorAll('path')].filter((p) => p.style.fill === 'var(--fx-sortilege-mist)'),
    ).toHaveLength(7)
    expect(foot!.querySelectorAll('path')).toHaveLength(22)
    for (const node of root.querySelectorAll<SVGElement>('svg *:not(defs, defs *)')) {
      // The lantern glows are painted by one soft radial gradient (a flat disc showed a hard edge).
      expect(node.style.fill).toMatch(
        /^(none|var\(--fx-sortilege-[a-z-]+\)|url\("?#sortilege-lantern-glow"?\))$/,
      )
      if (node.style.stroke !== '') expect(node.style.stroke).toMatch(/^var\(--fx-sortilege-/)
    }
  })

  it('keeps the strips at half and at static, without the lanterns glow at half, and animates nothing in them', () => {
    const half = layer()
    createAmbientScene('sortilege', half, { level: 'half', rnd: seeded(4) })
    expect(strips(half)).toHaveLength(3)
    expect(strips(half)[0]!.querySelectorAll('circle')).toHaveLength(0)
    const before = animations.started.length
    const still = layer()
    createAmbientScene('sortilege', still, { level: 'static', rnd: seeded(4) })
    expect(strips(still)).toHaveLength(3)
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
