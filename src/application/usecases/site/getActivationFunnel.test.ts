import { describe, expect, it } from 'vitest'
import { FINISHED_MIN_PHOTOS } from '../../../domain/feedback/finishedEvent'
import { MS_PER_DAY } from '../../../domain/shared/time'
import type { ActivationCounts } from '../../../domain/site/activationFunnel'
import type { ActivationFunnelReader, ActivationQuery } from '../../ports/activationFunnelReader'
import { FakeClock } from '../../testing/fakeClock'
import { makeGetActivationFunnel } from './getActivationFunnel'

const COUNTS: ActivationCounts = {
  accounts: { created: 4, withEvent: 3 },
  events: { created: 5, withGuestPhoto: 3, finished: 2, shared: 1 },
}

const setup = () => {
  const asked: ActivationQuery[] = []
  const funnel: ActivationFunnelReader = {
    read: async (query) => {
      asked.push(query)
      return COUNTS
    },
  }
  const clock = new FakeClock()
  return { asked, clock, run: makeGetActivationFunnel({ funnel, clock }) }
}

describe('getActivationFunnel', () => {
  it('counts the last thirty days when no period is named', async () => {
    const { asked, clock, run } = setup()

    const result = await run({})

    expect(result.ok && result.value.period).toBe('30d')
    expect(asked).toEqual([
      {
        since: new Date(clock.now().getTime() - 30 * MS_PER_DAY),
        finishedMinPhotos: FINISHED_MIN_PHOTOS,
      },
    ])
  })

  it('asks for no start at all for all time', async () => {
    const { asked, run } = setup()

    await run({ period: 'all' })

    expect(asked[0]?.since).toBeNull()
  })

  it('answers the counts with the period, its start, the instant and the threshold it used', async () => {
    const { clock, run } = setup()

    const result = await run({ period: '90d' })

    expect(result).toEqual({
      ok: true,
      value: {
        ...COUNTS,
        period: '90d',
        since: new Date(clock.now().getTime() - 90 * MS_PER_DAY),
        asOf: clock.now(),
        finishedMinPhotos: FINISHED_MIN_PHOTOS,
      },
    })
  })
})
