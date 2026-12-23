import { describe, expect, it } from 'vitest'
import { asClientId } from '../../domain/shared/ids'
import { siteOverviewContract } from '../../application/testing/contracts/siteOverviewContract'
import { closeDatabase } from './connection'
import { SqliteSiteOverview } from './sqliteSiteOverview'
import { migratedDb, revealDatabase, sqliteWorld } from './testing/sqliteSiteWorld'

/**
 * The shared contract over a real, migrated database, its world written through the real
 * repositories (`testing/sqliteSiteWorld.ts`). What the contract plants is everything a
 * client and a guest write; what it sweeps for is every trace of it in the overview.
 */
siteOverviewContract('sqlite', async () => {
  const db = migratedDb()
  return {
    overview: new SqliteSiteOverview(db),
    world: sqliteWorld(db),
    reveal: async () => revealDatabase(db),
    dispose: async () => {
      closeDatabase(db)
    },
  }
})

describe('the day the operator reads (spec 54)', () => {
  it('is the day where the party is, at noon UTC, never its hour', async () => {
    const db = migratedDb()
    db.exec(`
      INSERT INTO users (id, email, password_hash, created_at)
      VALUES ('u1', 'hote@example.test', 'hash:x', '2026-01-01T00:00:00.000Z');
      INSERT INTO clients (id, name, created_at) VALUES ('c1', 'Atelier', '2026-01-01T00:00:00.000Z');
      INSERT INTO events (id, owner_id, client_id, name, slug, join_code, status, settings,
                          quota_bytes, created_at, starts_at, time_zone, start_time_known)
      VALUES ('e1', 'u1', 'c1', 'Fête', 'fete', 'H7K2QM', 'live', '{}', 1000,
              '2026-01-01T00:00:00.000Z', '2026-06-12T22:30:00.000Z', 'Europe/Paris', 1);
    `)

    const page = await new SqliteSiteOverview(db).clientEvents(asClientId('c1'), { limit: 10 })

    expect(page?.items[0]?.startsAt).toEqual(new Date('2026-06-13T12:00:00.000Z'))
    closeDatabase(db)
  })
})
