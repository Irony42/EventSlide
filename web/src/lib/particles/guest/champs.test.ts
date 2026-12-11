import { describe, expect, it } from 'vitest'
import { useFakeAnimate } from '../../../testing/fakeAnimate'
import { seeded } from '../particles'
import { createGuestAmbient, createGuestBurst } from '.'
import { grassShare } from './champs'
import { phoneStage } from './kit'

describe("the Champs d'or phone", () => {
  useFakeAnimate()

  it('keeps the grass to a fringe at the foot, within a tenth of the height', () => {
    const stage = phoneStage(document.createElement('div'), seeded(1))
    expect(grassShare(stage) / stage.height).toBeLessThanOrEqual(0.1)
    const root = document.createElement('div')
    createGuestAmbient('champs', root, { level: 'full', rnd: seeded(1) })
    const rows = [...root.querySelectorAll('i')].filter((n) =>
      n.querySelector('svg'),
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
