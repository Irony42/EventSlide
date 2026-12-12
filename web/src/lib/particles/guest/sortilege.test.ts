import { describe, expect, it } from 'vitest'
import { useFakeAnimate } from '../../../testing/fakeAnimate'
import { seeded } from '../particles'
import { createGuestAmbient, createGuestBurst } from '.'
import { lanternPoint, oval } from './sortilege'
import { phoneStage } from './kit'
import { spot } from './helpers.testkit'

describe('the Sortilège phone', () => {
  useFakeAnimate()

  it("flickers a halo behind each of the four lanterns of the page's string", () => {
    const stage = phoneStage(document.createElement('div'), seeded(1))
    expect([0, 1, 2, 3].map((i) => lanternPoint(stage, i).x)).toEqual([
      48.75, 146.25, 243.75, 341.25,
    ])
    const root = document.createElement('div')
    createGuestAmbient('sortilege', root, { level: 'static', rnd: seeded(1) })
    expect([...root.querySelectorAll('i')].map(spot).filter((p) => p.y === 21)).toHaveLength(2)
  })

  it('fades each bank of mist and each lantern halo out before the edge of its own box', () => {
    // The round glow it is cut from is still strong where a box five times wider than high stops:
    // a hard curved rim across the phone, over the medallion and under the buttons (art review 12/12).
    const halo = oval(1000, 190, 'var(--fx-sortilege-mist)')
    expect(halo.style.height).toBe('190px')
    expect(halo.style.background).toMatch(/^radial-gradient\(closest-side,/)
    expect(halo.style.background).toMatch(/transparent 100%\)$/)
    const root = document.createElement('div')
    createGuestAmbient('sortilege', root, { level: 'static', rnd: seeded(1) })
    const halos = [...root.querySelectorAll<HTMLElement>('i')].filter((node) =>
      node.style.background.includes('fx-sortilege-mist'),
    )
    expect(halos.length).toBeGreaterThan(0)
    for (const node of halos)
      expect(node.style.background).toMatch(/^radial-gradient\(closest-side,/)
  })

  it('turns a swirl of twelve embers when a photo is sent', () => {
    expect(
      createGuestBurst('sortilege', document.createElement('div'), {
        level: 'full',
        rnd: seeded(2),
      }).fire(),
    ).toBe(12)
  })
})
