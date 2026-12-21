import { describe, expect, it } from 'vitest'
import { AT } from '../../application/testing/builders'
import {
  CONTRACT_EVENTS,
  eventMenuRepositoryContract,
} from '../../application/testing/contracts/eventMenuRepositoryContract'
import { asEventId } from '../../domain/shared/ids'
import { closeDatabase, openDatabase, type Db } from './connection'
import { migrations } from './migrations'
import { migrate } from './migrator'
import { SqliteEventMenuRepository } from './sqliteEventMenuRepository'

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

eventMenuRepositoryContract('sqlite', async () => {
  const db = seededDatabase()
  return {
    repository: new SqliteEventMenuRepository(db),
    dispose: async () => {
      closeDatabase(db)
    },
  }
})

describe('SqliteEventMenuRepository', () => {
  const menu = { courses: [{ label: 'Plat', dishes: ['Bœuf'] }], showOnInvite: false }

  it('is erased with its event', async () => {
    const db = seededDatabase()
    await new SqliteEventMenuRepository(db).save(asEventId('event-1'), menu, AT)
    db.prepare(`DELETE FROM events WHERE id = 'event-1'`).run()
    expect(db.prepare(`SELECT COUNT(*) AS n FROM event_menus`).get()).toEqual({ n: 0 })
    closeDatabase(db)
  })

  it('reads a stored menu a later rule tightened with less, and a broken one as none', async () => {
    const db = seededDatabase()
    const repository = new SqliteEventMenuRepository(db)
    const insert = db.prepare(
      `INSERT INTO event_menus (event_id, menu, show_on_invite, updated_at) VALUES (?, ?, 1, ?)`,
    )
    insert.run(
      'event-1',
      JSON.stringify({ courses: [{ label: 'Plat', dishes: ['a'.repeat(200), 'Bœuf'] }] }),
      AT.toISOString(),
    )
    insert.run('event-2', JSON.stringify([1, 2]), AT.toISOString())
    expect(await repository.find(asEventId('event-1'))).toEqual({
      courses: [{ label: 'Plat', dishes: ['Bœuf'] }],
      showOnInvite: true,
    })
    expect(await repository.find(asEventId('event-2'))).toBeNull()
    closeDatabase(db)
  })

  it('reads text that is not JSON as no menu (the CHECK keeps it out, a restored backup might not)', async () => {
    const db = seededDatabase()
    db.pragma('ignore_check_constraints = ON')
    db.prepare(
      `INSERT INTO event_menus (event_id, menu, show_on_invite, updated_at) VALUES ('event-1', '{oops', 1, ?)`,
    ).run(AT.toISOString())
    expect(await new SqliteEventMenuRepository(db).find(asEventId('event-1'))).toBeNull()
    closeDatabase(db)
  })

  it('refuses non-JSON text and a switch that is not 0 or 1', () => {
    const db = seededDatabase()
    const insert = (menuText: string, show: number) =>
      db
        .prepare(
          `INSERT INTO event_menus (event_id, menu, show_on_invite, updated_at) VALUES ('event-1', ?, ?, ?)`,
        )
        .run(menuText, show, AT.toISOString())
    expect(() => insert('{oops', 1)).toThrow(/CHECK/)
    expect(() => insert('{}', 2)).toThrow(/CHECK/)
    closeDatabase(db)
  })
})
