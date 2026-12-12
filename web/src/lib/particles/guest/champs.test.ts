import { describe, expect, it } from 'vitest'
import { useFakeAnimate } from '../../../testing/fakeAnimate'
import { seeded } from '../particles'
import { createGuestAmbient, createGuestBurst } from '.'
import { GRASS_REACH, grassShare } from './champs'
import { phoneStage, TOP_FRINGE } from './kit'

describe("the Champs d'or phone", () => {
  const animations = useFakeAnimate()

  it('keeps the grass to a fringe at the foot, within a tenth of the height', () => {
    const stage = phoneStage(document.createElement('div'), seeded(1))
    expect(grassShare(stage) / stage.height).toBeLessThanOrEqual(0.1)
    const root = document.createElement('div')
    createGuestAmbient('champs', root, { level: 'full', rnd: seeded(1) })
    const rows = [...root.querySelectorAll('i')].filter(
      (n) => n.querySelector('svg') && n.style.transformOrigin === '50% 100%',
    ) as HTMLElement[]
    expect(rows).toHaveLength(2)
    rows.forEach((row) => {
      expect(Number.parseFloat(row.style.height) / stage.height).toBeLessThanOrEqual(0.1)
      expect(Number.parseFloat(row.style.top) + Number.parseFloat(row.style.height)).toBeCloseTo(
        stage.height,
        0,
      )
    })
  })

  it('keeps every blade under the footer links: no tip more than GRASS_REACH above the foot', () => {
    const root = document.createElement('div')
    createGuestAmbient('champs', root, { level: 'full', rnd: seeded(2) })
    const stage = phoneStage(root, seeded(2))
    expect(GRASS_REACH).toBeLessThanOrEqual(34)
    const rows = [...root.querySelectorAll('i')].filter(
      (n) => n.querySelector('svg path') && n.style.transformOrigin === '50% 100%',
    )
    expect(rows).toHaveLength(2)
    rows.forEach((row) => {
      const d = row.querySelector('path')!.getAttribute('d') ?? ''
      const ys = [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => Number(m[2]))
      const top = Number.parseFloat(row.style.top) + Math.min(...ys)
      expect(stage.height - top).toBeLessThanOrEqual(GRASS_REACH)
    })
  })

  it('keeps the drifting seeds in the band at the top of the screen, over no line of the page, half transparent', () => {
    const root = document.createElement('div')
    createGuestAmbient('champs', root, { level: 'full', rnd: seeded(7) })
    const paths = animations.started.filter(
      (a) =>
        a.keyframes.length === 5 &&
        a.keyframes[0]!['opacity'] === 0 &&
        Number(a.timing.duration) >= 30000,
    )
    expect(paths).toHaveLength(2)
    paths.forEach((a) => {
      a.keyframes.forEach((k) => {
        const y = Number(/translate3d\([-\d.]+px, ([-\d.]+)px/.exec(String(k['transform']))?.[1])
        expect(y).toBeLessThanOrEqual(TOP_FRINGE - 18)
        expect(Number(k['opacity'])).toBeLessThanOrEqual(0.5)
      })
    })
  })

  it('has no ray at half and no drifting seed on a still page', () => {
    const half = createGuestAmbient('champs', document.createElement('div'), {
      level: 'half',
      rnd: seeded(1),
    })
    expect(half.pools.map((p) => p.cap)).toEqual([3, 1, 1])
    const still = createGuestAmbient('champs', document.createElement('div'), {
      level: 'static',
      rnd: seeded(1),
    })
    expect(still.pools[2]!.live).toBe(0)
  })

  it('crosses the page with a gust of seeds and pollen and opens a crown of eight stars', () => {
    expect(
      createGuestBurst('champs', document.createElement('div'), {
        level: 'full',
        rnd: seeded(4),
      }).fire(),
    ).toBe(18)
  })
})
