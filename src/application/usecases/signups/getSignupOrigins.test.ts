import { describe, expect, it } from 'vitest'
import { aForm, buildSignupScene } from '../../testing/signupScene'
import { makeGetSignupOrigins } from './getSignupOrigins'

const DAY = 24 * 60 * 60 * 1000

describe('getSignupOrigins', () => {
  it('always answers the four buckets, zeros included', async () => {
    const scene = buildSignupScene()
    const origins = makeGetSignupOrigins({ signups: scene.signups, clock: scene.clock })

    const result = await origins()

    expect(result.ok && result.value.map((line) => line.origin)).toEqual([
      'gallery',
      'invitation',
      'feed',
      'direct',
    ])
    expect(
      result.ok &&
        result.value.every(
          (line) =>
            line.last30.requested +
              line.last30.opened +
              line.allTime.requested +
              line.allTime.opened ===
            0,
        ),
    ).toBe(true)
  })

  it('counts a request without an origin as direct', async () => {
    const scene = buildSignupScene()
    await scene.submit(aForm())
    await scene.submit(aForm({ email: 'b@example.test', origin: 'feed' }))
    const origins = makeGetSignupOrigins({ signups: scene.signups, clock: scene.clock })

    const result = await origins()

    expect(result.ok && result.value.find((line) => line.origin === 'direct')).toMatchObject({
      last30: { requested: 1, opened: 0 },
    })
    expect(result.ok && result.value.find((line) => line.origin === 'feed')).toMatchObject({
      last30: { requested: 1, opened: 0 },
    })
  })

  it('reads the last 30 days without the 31st day back, and all time with it', async () => {
    const scene = buildSignupScene()
    await scene.submit(aForm({ origin: 'gallery' }))
    const origins = makeGetSignupOrigins({ signups: scene.signups, clock: scene.clock })

    scene.clock.advance(29 * DAY)
    const inside = await origins()
    scene.clock.advance(DAY)
    const outside = await origins()

    expect(inside.ok && inside.value[0]).toMatchObject({
      origin: 'gallery',
      last30: { requested: 1 },
      allTime: { requested: 1 },
    })
    expect(outside.ok && outside.value[0]).toMatchObject({
      last30: { requested: 0 },
      allTime: { requested: 1 },
    })
  })
})
