import { describe, expect, it } from 'vitest'
import { useFakeAnimate } from '../../../testing/fakeAnimate'
import { seeded } from '../particles'
import { createGuestAmbient, createGuestBurst } from '.'
import { spot } from './helpers.testkit'

describe('the Guinguette phone', () => {
  const animations = useFakeAnimate()

  it('puts its halos on the bulbs the page already draws (three at a still level), along the top', () => {
    const root = document.createElement('div')
    createGuestAmbient('guinguette', root, { level: 'static', rnd: seeded(2) })
    const halos = [...root.querySelectorAll('i')].map(spot).filter((p) => p.y === 25)
    expect(halos).toHaveLength(3)
    halos.forEach((p) => expect([32, 96, 160, 224, 288, 352]).toContain(Math.round(p.x)))
  })

  it('lets fireflies wander only while the decor moves', () => {
    const moving = createGuestAmbient('guinguette', document.createElement('div'), {
      level: 'full',
      rnd: seeded(2),
    })
    expect(moving.pools[1]!.live).toBe(5)
    const still = createGuestAmbient('guinguette', document.createElement('div'), {
      level: 'static',
      rnd: seeded(2),
    })
    expect(still.pools[1]!.live).toBe(0)
  })

  it('races the halos, then throws paper and sparks, when a photo is sent', () => {
    createGuestBurst('guinguette', document.createElement('div'), {
      level: 'full',
      rnd: seeded(2),
    }).fire()
    const races = animations.started.filter(
      (a) => a.timing.easing === 'ease-out' && a.timing.duration === 760,
    )
    expect(races).toHaveLength(6)
  })
})
