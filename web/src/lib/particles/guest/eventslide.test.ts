import { describe, expect, it } from 'vitest'
import { useFakeAnimate } from '../../../testing/fakeAnimate'
import { seeded } from '../particles'
import { createGuestAmbient, createGuestBurst } from '.'
import { garlandPoint } from './eventslide'
import { phoneStage } from './kit'
import { spot } from './helpers.testkit'

describe('the EventSlide phone', () => {
  const animations = useFakeAnimate()

  it('hangs the bulbs (four at full, two at a still level) in two swags along the very top, clear of the title', () => {
    const stage = phoneStage(document.createElement('div'), seeded(1))
    const points = [0, 1, 2, 3].map((k) => garlandPoint(stage, k))
    points.forEach((p) => expect(p.y).toBeLessThan(24))
    expect(points[1]!.x).toBeLessThan(stage.width / 2)
    expect(points[2]!.x).toBeGreaterThan(stage.width / 2)
    const root = document.createElement('div')
    createGuestAmbient('eventslide', root, { level: 'static', rnd: seeded(1) })
    const top = [...root.querySelectorAll('i')].map(spot).filter((p) => p.y < 24)
    expect(top).toHaveLength(2)
  })

  it('flares the four bulbs of the string when a photo is sent', () => {
    createGuestBurst('eventslide', document.createElement('div'), {
      level: 'full',
      rnd: seeded(3),
    }).fire()
    const flares = animations.started.filter(
      (a) => a.keyframes.length === 3 && a.timing.duration === 700,
    )
    expect(flares).toHaveLength(4)
  })
})
