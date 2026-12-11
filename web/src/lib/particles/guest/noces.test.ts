import { describe, expect, it } from 'vitest'
import { useFakeAnimate } from '../../../testing/fakeAnimate'
import { seeded } from '../particles'
import { createGuestAmbient, createGuestBurst } from '.'

describe('the Noces phone', () => {
  const animations = useFakeAnimate()

  it('lets five petals tumble, three bokehs breathe and four gold glints twinkle', () => {
    const scene = createGuestAmbient('noces', document.createElement('div'), {
      level: 'full',
      rnd: seeded(1),
    })
    expect(scene.pools.map((p) => p.live)).toEqual([5, 3, 4])
  })

  it('keeps the send shower off the middle of the page and crowns it with gold stars', () => {
    const drawn = createGuestBurst('noces', document.createElement('div'), {
      level: 'full',
      rnd: seeded(2),
    }).fire()
    expect(drawn).toBe(16)
    animations.started
      .filter((a) => a.timing.easing === 'linear')
      .forEach((a) => {
        const x = Number(/translate3d\((-?[\d.]+)px/.exec(String(a.keyframes[0]!['transform']))![1])
        expect(x < 130 || x > 260).toBe(true)
      })
  })
})
