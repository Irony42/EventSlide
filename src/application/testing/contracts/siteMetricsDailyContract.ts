import { describe, expect, it } from 'vitest'
import type { SiteMetricsDaily } from '../../ports/siteMetricsDaily'

/** The shared `SiteMetricsDaily` contract, run against the fake and the SQLite adapter. */
export const siteMetricsDailyContract = (
  name: string,
  makeSubject: () => Promise<{ daily: SiteMetricsDaily; dispose?: () => Promise<void> }>,
): void => {
  describe(`SiteMetricsDaily contract: ${name}`, () => {
    const AT = new Date('2026-12-17T10:00:00.000Z')
    const reading = (day: string, usedBytes: number, freeBytes = 5) => ({
      day,
      usedBytes,
      freeBytes,
    })

    const withDaily = async (body: (daily: SiteMetricsDaily) => Promise<void>): Promise<void> => {
      const { daily, dispose } = await makeSubject()
      try {
        await body(daily)
      } finally {
        await dispose?.()
      }
    }

    it('reads nothing back from an empty table', async () => {
      await withDaily(async (daily) => {
        expect(await daily.recent(30)).toEqual([])
      })
    })

    it('gives the readings back oldest first, whatever order they were written in', async () => {
      await withDaily(async (daily) => {
        await daily.record(reading('2026-12-17', 3), AT)
        await daily.record(reading('2026-12-15', 1), AT)
        await daily.record(reading('2026-12-16', 2), AT)
        expect((await daily.recent(30)).map((r) => r.usedBytes)).toEqual([1, 2, 3])
      })
    })

    it('replaces the reading of a day written twice', async () => {
      await withDaily(async (daily) => {
        await daily.record(reading('2026-12-17', 1, 10), AT)
        await daily.record(reading('2026-12-17', 9, 2), AT)
        expect(await daily.recent(30)).toEqual([reading('2026-12-17', 9, 2)])
      })
    })

    it('keeps only the most recent days asked for', async () => {
      await withDaily(async (daily) => {
        for (const day of ['01', '02', '03', '04'])
          await daily.record(reading(`2026-12-${day}`, 1), AT)
        expect((await daily.recent(2)).map((r) => r.day)).toEqual(['2026-12-03', '2026-12-04'])
      })
    })

    it('purges the days strictly before a day and says how many', async () => {
      await withDaily(async (daily) => {
        for (const day of ['01', '02', '03']) await daily.record(reading(`2026-12-${day}`, 1), AT)
        expect(await daily.purgeBefore('2026-12-03')).toBe(2)
        expect((await daily.recent(30)).map((r) => r.day)).toEqual(['2026-12-03'])
        expect(await daily.purgeBefore('2026-12-03')).toBe(0)
      })
    })
  })
}
