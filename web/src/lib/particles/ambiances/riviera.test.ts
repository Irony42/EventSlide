import { describe, expect, it, vi } from 'vitest'
import { useFakeAnimate } from '../../../testing/fakeAnimate'
import { seeded } from '../particles'
import { createAmbientScene, createBurstScene } from '../scenes'
import { AMBIANCES, hidesStaticGarland } from '.'
import { CROWN_MS, FOAM_LINE, SAIL, SEA_CEILING, SEA_ZONE } from './riviera'
import { PHOTO_AREA } from '../effects'
import type { BurstArea } from './types'

const layer = (): HTMLElement => document.createElement('div')

/**
 * The places the wall gives a burst besides its photograph (`features/wall/burstArea.ts`): on a spotlight
 * the strip of photograph between the caption and the corner card, on a mosaic the ground under the last
 * row of tiles. The sea of the arrival is drawn for them; nothing of it may land anywhere else.
 */
const SEA_STRIP = { x0: 0.25, x1: 0.65, y0: 0.82, y1: 1 }
const UNDER_TILES = { x0: 0, x1: 1, y0: 0.93, y1: 1 }
const SPOTLIGHT: BurstArea = { ...PHOTO_AREA, also: [SEA_STRIP] }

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

  it('arrives as a spray of glints from the sea, a foam band, a flare, a puff of foam and a crown', () => {
    const scene = createBurstScene('riviera', layer(), { level: 'full', rnd: seeded(5) })
    const drawn = scene.fire(SPOTLIGHT)
    expect(drawn).toBeGreaterThan(55)
    expect(drawn).toBeLessThanOrEqual(70)
    expect(scene.pools[0]!.peak).toBeLessThanOrEqual(70)
    const sprayed = animations.started.filter(
      (a) => a.keyframes.length === 4 && a.keyframes[1]!.offset === 0.3,
    )
    expect(sprayed).toHaveLength(38)
    sprayed.forEach((a) => {
      const y = Number(/, (-?[\d.]+)px, 0\)/.exec(String(a.keyframes[0]!['transform']))?.[1])
      expect(y).toBeGreaterThan(720 * 0.88)
    })
  })

  it('keeps every glint, drop and foam of the arrival under the last row of tiles (the crown aside)', () => {
    // The mosaic's last row ends 7 % (50.4 px) above the foot. The crown rings the photograph on purpose.
    const animate = vi.spyOn(HTMLElement.prototype, 'animate')
    const tile: BurstArea = { x0: 0.35, x1: 0.65, y0: 0.07, y1: 0.5, also: [UNDER_TILES] }
    createBurstScene('riviera', layer(), { level: 'full', rnd: seeded(5) }).fire(tile)
    expect(SEA_CEILING).toBeLessThanOrEqual(720 * 0.07)
    const sea = animate.mock.calls.filter(
      ([, timing]) => (timing as KeyframeAnimationOptions).duration !== CROWN_MS,
    )
    expect(sea.length).toBeGreaterThan(40)
    sea.forEach(([keyframes], i) => {
      const node = animate.mock.contexts[animate.mock.calls.indexOf(sea[i]!)] as HTMLElement
      const tall = Number.parseFloat(node.style.height)
      ;(keyframes as Keyframe[]).forEach((k) => {
        const t = String(k['transform'])
        const y = Number(/, (-?[\d.]+)px, 0\)/.exec(t)?.[1])
        const m = /scale\(([\d.]+)(?:, ([\d.]+))?\)/.exec(t)
        const scaleY = m === null ? 1 : Number(m[2] ?? m[1])
        expect(y - (tall * scaleY) / 2, t).toBeGreaterThanOrEqual(720 - SEA_CEILING)
      })
    })
  })

  it('draws no outline on the sea: the ripple is a puff of foam and foam glints, all filled', () => {
    const animate = vi.spyOn(HTMLElement.prototype, 'animate')
    createBurstScene('riviera', layer(), { level: 'full', rnd: seeded(5) }).fire()
    const nodes = animate.mock.contexts as HTMLElement[]
    nodes.forEach((node) => {
      expect(node.style.border).toBe('')
      expect(node.style.background).not.toMatch(
        /radial-gradient\(\s*(?:[a-z -]+,\s*)?transparent\b/,
      )
    })
    const puff = animate.mock.calls.findIndex(
      ([, t]) => (t as KeyframeAnimationOptions).duration === 1500,
    )
    expect(puff).toBeGreaterThanOrEqual(0)
  })

  it('sails a real boat, not a lone triangle: a hull, a mast, two sails and a wake, all filled', () => {
    const animate = vi.spyOn(HTMLElement.prototype, 'animate')
    createAmbientScene('riviera', layer(), { level: 'full', rnd: seeded(3) })
    const at = animate.mock.calls.findIndex(
      ([, t]) => (t as KeyframeAnimationOptions).duration === 110000,
    )
    const boat = animate.mock.contexts[at] as HTMLElement
    expect(boat.style.clipPath).toBe('')
    const parts = [...boat.querySelectorAll('svg path')] as SVGPathElement[]
    // Two sails and their shading, the mast, the boom, the hull and its gunwale.
    expect(parts.length).toBeGreaterThanOrEqual(8)
    parts.forEach((p) => {
      expect(p.style.fill).not.toBe('')
      expect(p.style.stroke).toBe('')
    })
    const wake = boat.querySelector('b')
    expect(wake).not.toBeNull()
    expect(Number.parseFloat(wake!.style.left)).toBeLessThan(0)
  })

  it('sails the boat on the strip of sea under the last row of tiles, never behind them', () => {
    createAmbientScene('riviera', layer(), { level: 'full', rnd: seeded(3) })
    const crossing = animations.started.find((a) => a.timing.duration === 110000)!
    const size = SAIL.size
    crossing.keyframes.forEach((k) => {
      const y = Number(/, (-?[\d.]+)px, 0\)/.exec(String(k['transform']))?.[1])
      // The mosaic's last row ends 7 % above the foot: the top of the mast stays under it.
      expect(y - size).toBeGreaterThanOrEqual(720 * 0.93)
      expect(y).toBeLessThanOrEqual(720)
    })
  })

  it('keeps the spray, the flare and the ripple between the caption and the invitation card', () => {
    // On a spotlight the caption ends about a quarter of the way across the foot and the corner card starts at
    // about two thirds. Aimed at a tile of the right column, the burst's sea still keeps between them.
    const tile: BurstArea = { x0: 0.67, x1: 0.97, y0: 0.07, y1: 0.5, also: [SEA_STRIP] }
    createBurstScene('riviera', layer(), { level: 'full', rnd: seeded(5) }).fire(tile)
    const [left, right] = [1280 * 0.25, 1280 * 0.65]
    const edges = (duration: number, size: number): [number, number] => {
      const a = animations.started.find((n) => n.timing.duration === duration)!
      const last = a.keyframes[a.keyframes.length - 1]!
      const m = /translate3d\((-?[\d.]+)px, [^)]*\) scale\(([\d.]+)/.exec(String(last['transform']))
      const half = (size * Number(m?.[2])) / 2
      return [Number(m?.[1]) - half, Number(m?.[1]) + half]
    }
    const [from, to] = edges(2200, 380)
    expect(from).toBeGreaterThan(left)
    expect(to).toBeLessThan(right)
    const puff = animations.started.find((n) => n.timing.duration === 1500)!
    const end = /translate3d\((-?[\d.]+)px, [^)]*\) scaleX\(([\d.]+)/.exec(
      String(puff.keyframes[puff.keyframes.length - 1]!['transform']),
    )
    const half = (150 * Number(end?.[2])) / 2
    expect(Number(end?.[1]) - half).toBeGreaterThan(left)
    expect(Number(end?.[1]) + half).toBeLessThan(right)
    const sprayed = animations.started.filter(
      (a) =>
        (a.keyframes.length === 4 && a.keyframes[1]!.offset === 0.3) ||
        (a.keyframes.length === 3 && a.keyframes[1]!.offset === 0.35 && a.timing.duration !== 2200),
    )
    expect(sprayed.length).toBeGreaterThan(0)
    sprayed.forEach((a) =>
      a.keyframes.forEach((k) => {
        const x = Number(/translate3d\((-?[\d.]+)px/.exec(String(k['transform']))?.[1])
        expect(x).toBeGreaterThan(left)
        expect(x).toBeLessThan(right)
      }),
    )
    expect(SEA_ZONE.x1).toBeLessThanOrEqual(0.56)
  })

  it('runs the foam low in the sea, under the lower edge of the corner card', () => {
    createBurstScene('riviera', layer(), { level: 'full', rnd: seeded(5) }).fire(SPOTLIGHT)
    const foam = animations.started.find((a) => a.timing.duration === 1700)!
    expect(FOAM_LINE).toBeLessThanOrEqual(16)
    foam.keyframes.forEach((k) => {
      const y = Number(/, (-?[\d.]+)px, 0\)/.exec(String(k['transform']))?.[1])
      // The spotlight's corner card ends about 4 % above the foot; the band (10 px) stays under it.
      expect(y - 5).toBeGreaterThan(720 * 0.965)
    })
  })

  it('rings the photograph that arrived with a crown that stays on it', () => {
    const tile = { x0: 0.67, x1: 0.97, y0: 0.07, y1: 0.5 }
    createBurstScene('riviera', layer(), { level: 'full', rnd: seeded(5) }).fire(tile)
    const crown = animations.started.filter((a) => a.timing.duration === CROWN_MS)
    expect(crown).toHaveLength(12)
    crown.forEach((a) => {
      const m = /translate3d\((-?[\d.]+)px, (-?[\d.]+)px/.exec(String(a.keyframes[1]!['transform']))
      const [x, y] = [Number(m?.[1]), Number(m?.[2])]
      expect(x).toBeGreaterThanOrEqual(tile.x0 * 1280)
      expect(x).toBeLessThanOrEqual(tile.x1 * 1280)
      expect(y).toBeGreaterThanOrEqual(tile.y0 * 720)
      expect(y).toBeLessThanOrEqual(tile.y1 * 720)
    })
  })

  it('draws no flare at half and halves the spray', () => {
    const scene = createBurstScene('riviera', layer(), { level: 'half', rnd: seeded(5) })
    scene.fire()
    expect(animations.started.filter((a) => a.timing.duration === 2200)).toHaveLength(0)
    expect(
      animations.started.filter((a) => a.keyframes.length === 4 && a.keyframes[1]?.offset === 0.3),
    ).toHaveLength(19)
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
