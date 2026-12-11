import { describe, expect, it } from 'vitest'
import { useFakeAnimate } from '../../../testing/fakeAnimate'
import { seeded } from '../particles'
import { createAmbientScene, createBurstScene } from '../scenes'
import { AMBIANCES } from '.'

const layer = (): HTMLElement => document.createElement('div')
const live = (pools: readonly { live: number }[]): number => pools.reduce((a, p) => a + p.live, 0)

describe('the EventSlide wall', () => {
  const animations = useFakeAnimate()

  it('hangs one string of 18 pinched cards, wire included, and removes it all at stop', () => {
    const root = layer()
    const scene = createAmbientScene('eventslide', root, { level: 'full', rnd: seeded(3) })
    const cards = scene.pools[scene.pools.length - 1]!
    expect(cards.cap).toBe(18)
    expect(cards.live).toBe(18)
    expect(root.querySelectorAll('svg')).toHaveLength(1)
    scene.stop()
    expect(root.children).toHaveLength(0)
  })

  it('shows every other card at half, with no aurora veils', () => {
    const full = createAmbientScene('eventslide', layer(), { level: 'full', rnd: seeded(3) })
    const half = createAmbientScene('eventslide', layer(), { level: 'half', rnd: seeded(3) })
    expect(full.pools[0]!.cap).toBe(3)
    expect(full.pools[0]!.live).toBe(3)
    // At half the first pool is already the sparkles: no veil pool was asked for.
    expect(AMBIANCES.eventslide.ambient.veils).toBe(3)
    expect(half.pools.map((p) => p.cap)).not.toContain(2)
    expect(half.pools[0]!.cap).toBe(9)
    expect(half.pools[half.pools.length - 1]!.live).toBe(9)
  })

  it('swings each card about its peg by 3 degrees', () => {
    createAmbientScene('eventslide', layer(), { level: 'full', rnd: seeded(3) })
    const swings = animations.started.filter(
      (a) =>
        [5600, 6300, 7000].includes(a.timing.duration as number) &&
        (a.timing.delay as number) % 330 === 0,
    )
    expect(swings.length).toBe(18)
    expect(String(swings[0]!.keyframes[0]!['transform'])).toMatch(/rotate\(-?\d+deg\)/)
  })

  it('lights the garland card after card on arrival, at full only', () => {
    const full = createBurstScene('eventslide', layer(), { level: 'full', rnd: seeded(5) })
    full.fire()
    const chase = animations.started.filter((a) => a.timing.duration === 900)
    expect(chase).toHaveLength(18)
    expect(chase.map((a) => a.timing.delay)).toEqual(chase.map((_, i) => i * 42))
    animations.started.length = 0
    createBurstScene('eventslide', layer(), { level: 'half', rnd: seeded(5) }).fire()
    expect(animations.started.filter((a) => a.timing.duration === 900)).toHaveLength(0)
  })

  it('holds a still decor of cards at static', () => {
    const scene = createAmbientScene('eventslide', layer(), { level: 'static', rnd: seeded(2) })
    expect(live(scene.pools)).toBeGreaterThan(0)
    expect(animations.started).toHaveLength(0)
  })
})

describe('the garland pegs', () => {
  useFakeAnimate()

  it('pinches every card with a peg, in the card itself so the pool stays at 18', () => {
    const root = layer()
    const scene = createAmbientScene('eventslide', root, { level: 'full', rnd: seeded(3) })
    const cards = scene.pools[scene.pools.length - 1]!
    const nodes = [...cards.layer.children].filter((n) => n.querySelector('i') !== null)
    expect(nodes).toHaveLength(18)
    expect(cards.live).toBe(18)
    nodes.forEach((n) => {
      const peg = n.querySelector<HTMLElement>('i')!
      expect(peg.style.top.startsWith('-')).toBe(true)
      expect(peg.style.background).toContain('var(--fx-eventslide-mauve)')
    })
  })

  it('pegs every other card at half, and keeps the pegs on a still decor', () => {
    const half = createAmbientScene('eventslide', layer(), { level: 'half', rnd: seeded(3) })
    expect(
      [...half.pools[half.pools.length - 1]!.layer.children].filter(
        (n) => n.querySelector('i') !== null,
      ),
    ).toHaveLength(9)
    const still = createAmbientScene('eventslide', layer(), { level: 'static', rnd: seeded(3) })
    expect(
      [...still.pools[still.pools.length - 1]!.layer.children].filter(
        (n) => n.querySelector('i') !== null,
      ),
    ).toHaveLength(9)
  })
})
