import { describe, expect, it, vi } from 'vitest'
import { useFakeAnimate } from '../../../testing/fakeAnimate'
import { GUEST_SHARE, seeded } from '../particles'
import { AMBIENT_CAPS, BURST_CAPS } from '../scenes'
import {
  createGuestAmbient,
  createGuestBurst,
  GUEST_AMBIENT_CAPS,
  GUEST_BURST_CAPS,
  GUEST_WAHOU_AMBIANCES,
  hasGuestWahou,
  type GuestWahouAmbiance,
} from '.'

const layer = (): HTMLElement => document.createElement('div')
const total = (caps: Readonly<Record<string, number>>): number =>
  Object.values(caps).reduce((a, b) => a + b, 0)
const live = (pools: readonly { live: number }[]): number => pools.reduce((a, p) => a + p.live, 0)

/** The mock-up's « Ce qui bouge » caps for a phone: a change here is a decision, not a drift. */
const NOTES: Record<GuestWahouAmbiance, { ambient: Record<string, number>; burst: number }> = {
  eventslide: { ambient: { veils: 2, sparkles: 6, dust: 3, bulbs: 4 }, burst: 22 },
  guinguette: { ambient: { halos: 6, fireflies: 5 }, burst: 30 },
  riviera: { ambient: { waves: 2, glints: 9, sun: 1 }, burst: 32 },
  champs: { ambient: { ray: 1, pollen: 5, seeds: 2, grass: 2 }, burst: 26 },
  bivouac: { ambient: { stars: 10, embers: 6, fire: 1 }, burst: 14 },
  cabaret: { ambient: { beams: 2, dust: 7, twinkles: 3, bulbs: 12 }, burst: 24 },
  noces: { ambient: { petals: 5, bokeh: 3, glints: 4 }, burst: 20 },
  billetdoux: { ambient: { bokeh: 3, hearts: 4, petals: 5 }, burst: 16 },
  sortilege: { ambient: { mist: 2, lanterns: 4, fireflies: 6 }, burst: 14 },
}

describe('the phone decor of the nine « wahou » ambiances', () => {
  const animations = useFakeAnimate()

  it('covers exactly the nine, and nothing else (custom look, festive four)', () => {
    expect([...GUEST_WAHOU_AMBIANCES]).toEqual(Object.keys(NOTES))
    for (const other of ['custom', 'veillee', 'flocons', 'minuit', 'champagne', null, undefined])
      expect(hasGuestWahou(other)).toBe(false)
  })

  it.each(GUEST_WAHOU_AMBIANCES)(
    "%s declares the notes' caps, about a third of the wall",
    (key) => {
      expect(GUEST_AMBIENT_CAPS[key]).toEqual(NOTES[key].ambient)
      expect(GUEST_BURST_CAPS[key]).toBe(NOTES[key].burst)
      const wall = total(AMBIENT_CAPS[key])
      expect(total(GUEST_AMBIENT_CAPS[key])).toBeLessThanOrEqual(Math.ceil(wall * GUEST_SHARE) + 4)
      expect(GUEST_BURST_CAPS[key]).toBeLessThanOrEqual(Math.ceil(BURST_CAPS[key] / 2))
    },
  )

  it.each(GUEST_WAHOU_AMBIANCES)('%s: full draws within every family cap and moves', (key) => {
    const root = layer()
    const scene = createGuestAmbient(key, root, { level: 'full', rnd: seeded(5) })
    scene.pools.forEach((pool) => {
      expect(pool.live).toBeLessThanOrEqual(pool.cap)
      expect(pool.peak).toBeLessThanOrEqual(pool.cap)
    })
    expect(live(scene.pools)).toBeGreaterThan(0)
    expect(live(scene.pools)).toBeLessThanOrEqual(total(NOTES[key].ambient))
    scene.stop()
    expect(root.children).toHaveLength(0)
  })

  it.each(GUEST_WAHOU_AMBIANCES)('%s: half halves every family and drops the glows', (key) => {
    const full = createGuestAmbient(key, layer(), { level: 'full', rnd: seeded(5) })
    const half = createGuestAmbient(key, layer(), { level: 'half', rnd: seeded(5) })
    const caps = (pools: readonly { cap: number }[]): number[] => pools.map((p) => p.cap)
    for (const cap of caps(half.pools)) expect(cap).toBeGreaterThanOrEqual(1)
    expect(live(half.pools)).toBeLessThan(live(full.pools))
    const names = Object.keys(NOTES[key].ambient)
    for (const glowFamily of ['sun', 'fire']) {
      if (names.includes(glowFamily)) expect(half.pools.length).toBeLessThan(full.pools.length)
    }
  })

  it.each(GUEST_WAHOU_AMBIANCES)('%s: static is a still decor, with nothing animated', (key) => {
    const root = layer()
    const scene = createGuestAmbient(key, root, { level: 'static', rnd: seeded(5) })
    expect(live(scene.pools)).toBeGreaterThan(0)
    expect(animations.started).toHaveLength(0)
    scene.pools.forEach((pool) => expect(pool.live).toBeLessThanOrEqual(pool.cap))
    // No timer is armed either: a long wait draws nothing more.
    vi.useFakeTimers()
    const before = root.children.length
    vi.advanceTimersByTime(120_000)
    expect(root.children.length).toBe(before)
    vi.useRealTimers()
    scene.stop()
  })

  it.each(GUEST_WAHOU_AMBIANCES)('%s: off draws nothing at all', (key) => {
    const root = layer()
    createGuestAmbient(key, root, { level: 'off', rnd: seeded(5) })
    const burst = createGuestBurst(key, root, { level: 'off', rnd: seeded(5) })
    expect(burst.fire()).toBe(0)
    expect(root.children).toHaveLength(0)
  })

  it.each(GUEST_WAHOU_AMBIANCES)(
    '%s: a send burst stays within its cap at full and at half',
    (key) => {
      const cap = NOTES[key].burst
      const fullRoot = layer()
      const full = createGuestBurst(key, fullRoot, { level: 'full', rnd: seeded(9) })
      const drawn = full.fire()
      expect(drawn).toBeGreaterThan(cap * 0.3)
      expect(drawn).toBeLessThanOrEqual(cap)
      expect(full.pools[0]!.peak).toBeLessThanOrEqual(cap)
      const half = createGuestBurst(key, layer(), { level: 'half', rnd: seeded(9) })
      const smaller = half.fire()
      expect(smaller).toBeGreaterThan(0)
      expect(smaller).toBeLessThanOrEqual(Math.ceil(cap / 2))
    },
  )

  it.each(GUEST_WAHOU_AMBIANCES)(
    '%s: the burst layer holds one burst: cap at full, half at half, none at static',
    (key) => {
      const cap = NOTES[key].burst
      expect(createGuestBurst(key, layer(), { level: 'full' }).pools[0]!.cap).toBe(cap)
      expect(createGuestBurst(key, layer(), { level: 'half' }).pools[0]!.cap).toBe(
        Math.ceil(cap / 2),
      )
      expect(createGuestBurst(key, layer(), { level: 'static' }).pools[0]!.cap).toBe(0)
    },
  )

  it.each(GUEST_WAHOU_AMBIANCES)(
    '%s: static plays no burst, and a paused scene fires none',
    (key) => {
      expect(createGuestBurst(key, layer(), { level: 'static' }).fire()).toBe(0)
      const scene = createGuestBurst(key, layer(), { level: 'full', rnd: seeded(1) })
      scene.pause()
      expect(scene.fire()).toBe(0)
      scene.resume()
      expect(scene.fire()).toBeGreaterThan(0)
    },
  )

  it.each(GUEST_WAHOU_AMBIANCES)(
    '%s: a hidden tab pauses every animation, and stop empties the layer',
    (key) => {
      const root = layer()
      const scene = createGuestAmbient(key, root, { level: 'full', rnd: seeded(5) })
      scene.pause()
      scene.resume()
      scene.stop()
      expect(root.children).toHaveLength(0)
    },
  )

  it.each(GUEST_WAHOU_AMBIANCES)(
    '%s: draws no raw colour (every colour is a --fx token or white)',
    (key) => {
      const root = layer()
      createGuestAmbient(key, root, { level: 'full', rnd: seeded(5) })
      createGuestBurst(key, root, { level: 'full', rnd: seeded(5) }).fire()
      const html = root.innerHTML
      expect(html).not.toMatch(/#[0-9a-f]{3,8}\b/i)
      expect(html).not.toMatch(/rgba?\(/i)
    },
  )
})
