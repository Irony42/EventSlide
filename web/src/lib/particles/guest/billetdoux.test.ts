import { describe, expect, it } from 'vitest'
import { useFakeAnimate } from '../../../testing/fakeAnimate'
import { seeded } from '../particles'
import { createGuestAmbient, createGuestBurst } from '.'

describe('the Billet doux phone', () => {
  useFakeAnimate()

  it('adds nothing at the top, where the page hangs its own hearts', () => {
    const root = document.createElement('div')
    createGuestAmbient('billetdoux', root, { level: 'static', rnd: seeded(1) })
    const tops = [...root.querySelectorAll('i')].map((n) =>
      Number(/translate3d\(-?[\d.]+px, (-?[\d.]+)px/.exec((n as HTMLElement).style.transform)![1]),
    )
    expect(tops.length).toBe(7)
    tops.forEach((y) => expect(y).toBeGreaterThan(60))
  })

  it('lifts nine hearts, and only hearts, when a photo is sent', () => {
    const root = document.createElement('div')
    const drawn = createGuestBurst('billetdoux', root, { level: 'full', rnd: seeded(2) }).fire()
    expect(drawn).toBe(9)
    expect(root.querySelectorAll('i')).toHaveLength(9)
  })
})
