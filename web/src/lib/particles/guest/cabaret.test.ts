import { describe, expect, it } from 'vitest'
import { useFakeAnimate } from '../../../testing/fakeAnimate'
import { seeded } from '../particles'
import { createGuestAmbient, createGuestBurst } from '.'
import { marqueePoint } from './cabaret'
import { phoneStage } from './kit'

describe('the Cabaret phone', () => {
  const animations = useFakeAnimate()

  it('runs the marquee down both edges: six bulbs a side, on the very edge', () => {
    const stage = phoneStage(document.createElement('div'), seeded(1))
    const points = Array.from({ length: 12 }, (_, i) => marqueePoint(stage, i))
    expect(points.filter((p) => p.x < 10)).toHaveLength(6)
    expect(points.filter((p) => p.x > stage.width - 10)).toHaveLength(6)
  })

  it('lights the bulbs in two phases, every 1.6 s', () => {
    createGuestAmbient('cabaret', document.createElement('div'), { level: 'full', rnd: seeded(1) })
    const chase = animations.started.filter((a) => a.timing.duration === 1600)
    expect(chase).toHaveLength(12)
    const first = chase.map((a) => a.keyframes[0]!['opacity'])
    expect(first.filter((o) => o === 1)).toHaveLength(6)
    expect(first.filter((o) => o === 0.22)).toHaveLength(6)
  })

  it('drops gold confetti along the edges, not through the middle', () => {
    const stage = phoneStage(document.createElement('div'), seeded(1))
    createGuestBurst('cabaret', document.createElement('div'), {
      level: 'full',
      rnd: seeded(6),
    }).fire()
    const falls = animations.started.filter((a) => a.timing.easing === 'linear')
    expect(falls.length).toBeGreaterThanOrEqual(10)
    falls.forEach((a) => {
      const x = Number(/translate3d\((-?[\d.]+)px/.exec(String(a.keyframes[0]!['transform']))![1])
      expect(x < 110 || x > stage.width - 110).toBe(true)
    })
  })
})
