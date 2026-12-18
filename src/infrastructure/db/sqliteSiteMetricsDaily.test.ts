import { describe, expect, it } from 'vitest'
import { siteMetricsDailyContract } from '../../application/testing/contracts/siteMetricsDailyContract'
import { closeDatabase, openDatabase, type Db } from './connection'
import { migrations } from './migrations'
import { migrate } from './migrator'
import { SqliteSiteMetricsDaily } from './sqliteSiteMetricsDaily'

const migratedDatabase = (): Db => {
  const db = openDatabase({ path: ':memory:' })
  migrate(db, migrations)
  return db
}

siteMetricsDailyContract('sqlite', async () => {
  const db = migratedDatabase()
  return {
    daily: new SqliteSiteMetricsDaily(db),
    dispose: async () => {
      closeDatabase(db)
    },
  }
})

describe('SqliteSiteMetricsDaily', () => {
  it('keeps one row per day, with the instant of the last write', async () => {
    const db = migratedDatabase()
    const daily = new SqliteSiteMetricsDaily(db)
    await daily.record(
      { day: '2026-12-17', usedBytes: 1, freeBytes: 2 },
      new Date('2026-12-17T01:00:00Z'),
    )
    await daily.record(
      { day: '2026-12-17', usedBytes: 3, freeBytes: 4 },
      new Date('2026-12-17T02:00:00Z'),
    )

    expect(db.prepare(`SELECT * FROM site_metrics_daily`).all()).toEqual([
      {
        day: '2026-12-17',
        media_used_bytes: 3,
        media_free_bytes: 4,
        recorded_at: '2026-12-17T02:00:00.000Z',
      },
    ])
    closeDatabase(db)
  })

  it('refuses a day that is not ten characters long', async () => {
    const db = migratedDatabase()
    const daily = new SqliteSiteMetricsDaily(db)
    await expect(
      daily.record({ day: '2026-12', usedBytes: 1, freeBytes: 1 }, new Date()),
    ).rejects.toThrow()
    closeDatabase(db)
  })
})
