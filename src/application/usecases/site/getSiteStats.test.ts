import { describe, expect, it } from 'vitest'
import { FINISHED_MIN_PHOTOS } from '../../../domain/feedback/finishedEvent'
import { MS_PER_DAY } from '../../../domain/shared/time'
import { shapeViolations } from '../../../domain/site/overviewShape'
import { SITE_STATS_SHAPE } from '../../../domain/site/instanceStats'
import { FakeClock } from '../../testing/fakeClock'
import { EMPTY_SITE_STATS_RAW, FakeSiteStatsReader } from '../../testing/fakeSiteStatsReader'
import { makeGetSiteStats, SITE_STATS_CACHE_MS } from './getSiteStats'

const setup = () => {
  const reader = new FakeSiteStatsReader(EMPTY_SITE_STATS_RAW)
  const clock = new FakeClock()
  return { reader, clock, run: makeGetSiteStats({ stats: reader, clock, timeZone: 'UTC' }) }
}

describe('getSiteStats', () => {
  it('reads the last thirty days, and the thirty before them, when no period is named', async () => {
    const { reader, clock, run } = setup()

    const result = await run({})

    expect(result.ok && result.value.period).toBe('30d')
    const since = new Date(clock.now().getTime() - 30 * MS_PER_DAY)
    expect(reader.asked).toEqual([
      {
        window: { since, until: clock.now() },
        previousWindow: { since: new Date(since.getTime() - 30 * MS_PER_DAY), until: since },
        finishedMinPhotos: FINISHED_MIN_PHOTOS,
      },
    ])
  })

  it('asks for no start and no previous window for all time', async () => {
    const { reader, run } = setup()

    await run({ period: 'all' })

    expect(reader.asked[0]?.window.since).toBeNull()
    expect(reader.asked[0]?.previousWindow).toBeNull()
  })

  it('answers the page figures in the declared shape', async () => {
    const { run } = setup()

    const result = await run({ period: '7d' })

    expect(result.ok && shapeViolations(SITE_STATS_SHAPE, result.value)).toEqual([])
    expect(result.ok && result.value.activity.changes?.photos.direction).toBe('same')
  })

  describe('the cache', () => {
    it('answers a reload within a minute without reading again, per period', async () => {
      const { reader, clock, run } = setup()

      await run({ period: '7d' })
      clock.advance(SITE_STATS_CACHE_MS - 1)
      await run({ period: '7d' })
      expect(reader.asked).toHaveLength(1)

      await run({ period: '90d' })
      expect(reader.asked).toHaveLength(2)
    })

    it('reads again once a minute has passed, and answers for the clock of that moment', async () => {
      const { reader, clock, run } = setup()

      const first = await run({})
      clock.advance(SITE_STATS_CACHE_MS)
      const second = await run({})

      expect(reader.asked).toHaveLength(2)
      expect(
        first.ok && second.ok && second.value.asOf.getTime() - first.value.asOf.getTime(),
      ).toBe(SITE_STATS_CACHE_MS)
    })
  })
})
