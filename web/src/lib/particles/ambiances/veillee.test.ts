import { describe, expect, it } from 'vitest'
import { useFakeAnimate } from '../../../testing/fakeAnimate'
import { seeded } from '../particles'
import { createBurstScene } from '../scenes'

const layer = (): HTMLElement => document.createElement('div')

describe('the Veillée arrival', () => {
  const animations = useFakeAnimate()

  it("shines its star in the photograph's upper corner, never on the subject in the middle", () => {
    const area = { x0: 0.2, x1: 0.8, y0: 0.2, y1: 0.6 }
    createBurstScene('veillee', layer(), { level: 'full', rnd: seeded(5) }).fire(area)
    // The star is the one node that lives three seconds.
    const star = animations.started.find((a) => a.timing.duration === 3000)
    expect(star).toBeDefined()
    const xy = (k: Keyframe): [number, number] => {
      const m = String(k['transform']).match(/translate3d\((-?[\d.]+)px, (-?[\d.]+)px, 0\)/)
      return [Number(m?.[1]), Number(m?.[2])]
    }
    const width = 1280
    const height = 720
    const centre = { x: 0.5 * width, y: 0.4 * height }
    for (const k of star!.keyframes) {
      const [x, y] = xy(k)
      // Well to the right of the middle and in the upper part of the photograph.
      expect(x).toBeGreaterThan(centre.x + 0.2 * width)
      expect(y).toBeLessThan(centre.y)
    }
  })
})
