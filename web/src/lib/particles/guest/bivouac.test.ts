import { describe, expect, it } from 'vitest'
import { useFakeAnimate } from '../../../testing/fakeAnimate'
import { seeded } from '../particles'
import { createGuestAmbient, createGuestBurst } from '.'

describe('the Bivouac phone', () => {
  useFakeAnimate()

  it('twinkles ten stars, lights the fire in the bottom-left corner and lifts six embers', () => {
    const root = document.createElement('div')
    const scene = createGuestAmbient('bivouac', root, { level: 'full', rnd: seeded(1) })
    expect(scene.pools.map((p) => p.live)).toEqual([10, 1, 6])
  })

  it('drops the fire glow at half', () => {
    const half = createGuestAmbient('bivouac', document.createElement('div'), {
      level: 'half',
      rnd: seeded(1),
    })
    expect(half.pools.map((p) => p.cap)).toEqual([5, 3])
  })

  it('throws a small salvo of streaks and sparks when a photo is sent', () => {
    const drawn = createGuestBurst('bivouac', document.createElement('div'), {
      level: 'full',
      rnd: seeded(2),
    }).fire()
    expect(drawn).toBe(12)
  })
})
