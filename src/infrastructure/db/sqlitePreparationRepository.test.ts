import { describe, expect, it } from 'vitest'
import { AT } from '../../application/testing/builders'
import {
  CONTRACT_EVENTS,
  preparationRepositoryContract,
} from '../../application/testing/contracts/preparationRepositoryContract'
import { asEventId } from '../../domain/shared/ids'
import { closeDatabase, openDatabase, type Db } from './connection'
import { migrations } from './migrations'
import { migrate } from './migrator'
import { SqlitePreparationRepository } from './sqlitePreparationRepository'

const seededDatabase = (): Db => {
  const db = openDatabase({ path: ':memory:' })
  migrate(db, migrations)
  db.prepare(
    `INSERT INTO users (id, email, password_hash, created_at) VALUES ('user-host', 'h@example.test', 'hash:x', ?)`,
  ).run(AT.toISOString())
  const insertEvent = db.prepare(
    `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at)
          VALUES (@id, 'user-host', @id, @id, @id, 'draft', '{}', 1000000000, @at)`,
  )
  for (const id of CONTRACT_EVENTS) insertEvent.run({ id, at: AT.toISOString() })
  return db
}

preparationRepositoryContract('sqlite', async () => {
  const db = seededDatabase()
  return {
    repository: new SqlitePreparationRepository(db),
    dispose: async () => {
      closeDatabase(db)
    },
  }
})

describe('SqlitePreparationRepository', () => {
  it('is erased with its event', async () => {
    const db = seededDatabase()
    const repository = new SqlitePreparationRepository(db)
    await repository.acknowledge(asEventId('event-1'), 'print', AT)
    db.prepare(`DELETE FROM events WHERE id = 'event-1'`).run()
    expect(db.prepare(`SELECT COUNT(*) AS n FROM event_preparation`).get()).toEqual({ n: 0 })
    closeDatabase(db)
  })
})
