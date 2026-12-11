import { describe, expect, it } from 'vitest'
import { useFakeAnimate } from '../../../testing/fakeAnimate'
import { seeded } from '../particles'
import { createGuestAmbient, createGuestBurst } from '.'
import { lanternPoint } from './sortilege'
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

  it('turns a swirl of twelve embers when a photo is sent', () => {
    expect(
      createGuestBurst('sortilege', document.createElement('div'), {
        level: 'full',
        rnd: seeded(2),
      }).fire(),
    ).toBe(12)
  })
})
