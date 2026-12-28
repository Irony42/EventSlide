import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { openDatabase, type Db } from '../connection'
import { migrations } from '../migrations'
import { migrate, status } from '../migrator'
import { migratedDb, writeMigratedDatabase } from './migratedDatabase'

/** What a connection is set to: everything `applyPragmas` touches, and the two the file carries. */
const PRAGMAS = [
  'foreign_keys',
  'journal_mode',
  'synchronous',
  'busy_timeout',
  'temp_store',
  'cache_size',
  'encoding',
  'page_size',
]

const settingsOf = (db: Db): unknown[] =>
  PRAGMAS.map((name) => [name, db.pragma(name, { simple: true })])

const schemaOf = (db: Db): unknown[] =>
  db.prepare('SELECT type, name, sql FROM sqlite_master ORDER BY type, name').all()

const countUsers = (db: Db): unknown => db.prepare('SELECT COUNT(*) AS n FROM users').get()

const addUser = (db: Db): void => {
  db.prepare(
    `INSERT INTO users (id, email, password_hash, created_at)
          VALUES ('u1', 'a@example.test', 'hash:x', '2026-06-20T11:00:00.000Z')`,
  ).run()
}

describe('the copied migrated database of the tests', () => {
  it('gives every caller a database of its own: a write in one is not seen in another', () => {
    const first = migratedDb()
    const open = migratedDb()

    addUser(first)

    expect(countUsers(first)).toEqual({ n: 1 })
    expect(countUsers(open)).toEqual({ n: 0 })
    expect(countUsers(migratedDb())).toEqual({ n: 0 })
  })

  it('is the database the product opens and migrates: same pragmas, same schema, same ledger', () => {
    const real = openDatabase({ path: ':memory:' })
    migrate(real, migrations)
    const copy = migratedDb()

    expect(settingsOf(copy)).toEqual(settingsOf(real))
    expect(schemaOf(copy)).toEqual(schemaOf(real))
    expect(status(copy, migrations).applied.map((row) => row.checksum)).toEqual(
      status(real, migrations).applied.map((row) => row.checksum),
    )
    expect(status(copy, migrations).pending).toEqual([])
    expect(() =>
      copy
        .prepare(`INSERT INTO event_purge_notices (event_id, level, sent_at) VALUES (?, ?, ?)`)
        .run('evt-nobody', 1, '2026-06-20T11:00:00.000Z'),
    ).toThrow(/FOREIGN KEY/)
  })

  it('writes a file that a boot finds already at the head', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'eventslide-template-'))
    const path = join(directory, 'eventslide.sqlite')
    try {
      await writeMigratedDatabase(path)
      const db = openDatabase({ path })
      try {
        expect(migrate(db, migrations)).toEqual([])
      } finally {
        db.close()
      }
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })
})
