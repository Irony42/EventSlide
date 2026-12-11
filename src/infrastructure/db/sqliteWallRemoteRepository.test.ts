import { describe, expect, it } from 'vitest'
import {
  WALL_REMOTE_CONTRACT_FIXTURES,
  wallRemoteRepositoryContract,
} from '../../application/testing/contracts/wallRemoteRepositoryContract'
import { AT } from '../../application/testing/builders'
import { asEventId, asPhotoId } from '../../domain/shared/ids'
import { EMPTY_WALL_REMOTE } from '../../domain/slideshow/wallRemote'
import { closeDatabase, openDatabase, type Db } from './connection'
import { migrate } from './migrator'
import { migrations } from './migrations'
import { SqliteWallRemoteRepository } from './sqliteWallRemoteRepository'

const ISO_AT = AT.toISOString()

/** The parents the contract's rows point at; `PRAGMA foreign_keys` is ON for every connection. */
const migratedDatabase = (): Db => {
  const db = openDatabase({ path: ':memory:' })
  migrate(db, migrations)
  db.prepare(
    `INSERT INTO users (id, email, password_hash, created_at) VALUES ('user-host', 'h@example.test', 'x', ?)`,
  ).run(ISO_AT)
  for (const id of WALL_REMOTE_CONTRACT_FIXTURES.eventIds) {
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at)
            VALUES (?, 'user-host', ?, ?, ?, 'live', '{}', 1000000000, ?)`,
    ).run(id, id, id, id, ISO_AT)
  }
  for (const { id, eventId } of WALL_REMOTE_CONTRACT_FIXTURES.photos) {
    db.prepare(
      `INSERT INTO photos (id, event_id, author_user_id, status, content_hash, width, height, byte_size, created_at)
            VALUES (?, ?, 'user-host', 'published', ?, 10, 10, 1, ?)`,
    ).run(id, eventId, id.padEnd(64, '0'), ISO_AT)
  }
  return db
}

wallRemoteRepositoryContract('sqlite', async () => {
  const db = migratedDatabase()
  return { repo: new SqliteWallRemoteRepository(db), dispose: async () => closeDatabase(db) }
})

describe('SqliteWallRemoteRepository schema behaviour', () => {
  const WEDDING = asEventId('evt-wedding')

  it('saves nothing for an event that does not exist, instead of tripping the foreign key', async () => {
    const db = migratedDatabase()
    const repo = new SqliteWallRemoteRepository(db)

    await repo.save(asEventId('ghost'), { ...EMPTY_WALL_REMOTE, pausedAtMs: 1 }, AT)

    expect(db.prepare(`SELECT COUNT(*) AS n FROM event_wall_remote`).get()).toEqual({ n: 0 })
    closeDatabase(db)
  })

  it('goes with its event (ON DELETE CASCADE)', async () => {
    const db = migratedDatabase()
    const repo = new SqliteWallRemoteRepository(db)
    await repo.save(WEDDING, { ...EMPTY_WALL_REMOTE, pausedAtMs: 1 }, AT)

    db.prepare(`DELETE FROM events WHERE id = 'evt-wedding'`).run()

    expect(db.prepare(`SELECT COUNT(*) AS n FROM event_wall_remote`).get()).toEqual({ n: 0 })
    closeDatabase(db)
  })

  it('reads a moment whose kind the catalogue no longer knows, or half written, as no moment', async () => {
    const db = migratedDatabase()
    const repo = new SqliteWallRemoteRepository(db)
    await repo.save(WEDDING, { ...EMPTY_WALL_REMOTE, pausedAtMs: 7 }, AT)
    const set = db.prepare(
      `UPDATE event_wall_remote SET moment_kind = ?, moment_started_at = ?, moment_until = ?`,
    )
    set.run('retired', AT.toISOString(), AT.toISOString())
    expect((await repo.find(WEDDING)).moment).toBeNull()
    set.run('maries', AT.toISOString(), null)
    expect((await repo.find(WEDDING)).moment).toBeNull()
    expect((await repo.find(WEDDING)).pausedAtMs).toBe(7)
    closeDatabase(db)
  })

  it('keeps a playing moment when the featured photograph is erased', async () => {
    const db = migratedDatabase()
    const repo = new SqliteWallRemoteRepository(db)
    const moment = {
      kind: 'feu' as const,
      startedAtMs: AT.getTime(),
      untilMs: AT.getTime() + 14_000,
    }
    await repo.save(
      WEDDING,
      {
        ...EMPTY_WALL_REMOTE,
        featured: { photoId: asPhotoId('p-1'), untilMs: AT.getTime() + 5000 },
        moment,
      },
      AT,
    )
    db.prepare(`DELETE FROM photos WHERE id = 'p-1'`).run()
    expect((await repo.find(WEDDING)).moment).toEqual(moment)
    closeDatabase(db)
  })

  it('stops featuring a photograph that is erased (ON DELETE SET NULL), keeping the rest', async () => {
    const db = migratedDatabase()
    const repo = new SqliteWallRemoteRepository(db)
    await repo.save(
      WEDDING,
      {
        pausedAtMs: 7,
        featured: { photoId: asPhotoId('p-1'), untilMs: AT.getTime() + 5000 },
        qrHiddenUntilMs: null,
        moment: null,
      },
      AT,
    )

    db.prepare(`DELETE FROM photos WHERE id = 'p-1'`).run()

    expect(await repo.find(WEDDING)).toEqual({ ...EMPTY_WALL_REMOTE, pausedAtMs: 7 })
    closeDatabase(db)
  })
})
