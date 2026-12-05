import { describe, expect, it } from 'vitest'
import { AT } from '../../application/testing/builders'
import {
  CONTRACT_USERS,
  aFeedback,
  hostFeedbackRepositoryContract,
} from '../../application/testing/contracts/hostFeedbackRepositoryContract'
import { asUserId } from '../../domain/shared/ids'
import { closeDatabase, type Db } from './connection'
import { SqliteHostFeedbackRepository } from './sqliteHostFeedbackRepository'
import { migratedDb } from './testing/sqliteSiteWorld'

const iso = (hoursAfter: number): string =>
  new Date(AT.getTime() + hoursAfter * 3_600_000).toISOString()

const seededDatabase = (): Db => {
  const db = migratedDb()
  for (const id of CONTRACT_USERS) {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, 'hash:x', ?)`,
    ).run(id, `${id}@example.test`, AT.toISOString())
  }
  return db
}

hostFeedbackRepositoryContract('sqlite', async () => {
  const db = seededDatabase()
  return {
    repository: new SqliteHostFeedbackRepository(db),
    dispose: async () => {
      closeDatabase(db)
    },
  }
})

const addClient = (
  db: Db,
  id: string,
  owner: string,
  over: { suspended?: boolean; closing?: boolean } = {},
): void => {
  db.prepare(
    `INSERT INTO clients (id, name, created_at, suspended_at, purge_after) VALUES (?, ?, ?, ?, ?)`,
  ).run(id, `Client ${id}`, iso(0), over.suspended ? iso(1) : null, over.closing ? iso(1) : null)
  db.prepare(
    `INSERT INTO client_members (client_id, user_id, role, granted_at) VALUES (?, ?, 'owner', ?)`,
  ).run(id, owner, iso(0))
}

const addEvent = (
  db: Db,
  id: string,
  clientId: string,
  over: { status?: string; opened?: boolean; closedAt?: string | null; takenDown?: boolean } = {},
): void => {
  db.prepare(
    `INSERT INTO events (id, owner_id, client_id, name, slug, join_code, status, settings, quota_bytes,
                         created_at, opened_at, closed_at, taken_down_at)
     VALUES (?, 'user-1', ?, ?, ?, ?, ?, '{}', 1000000000, ?, ?, ?, ?)`,
  ).run(
    id,
    clientId,
    `Event ${id}`,
    id,
    id,
    over.status ?? 'live',
    iso(0),
    over.opened === false ? null : iso(1),
    over.closedAt ?? null,
    over.takenDown ? iso(2) : null,
  )
}

interface PhotoOptions {
  readonly test?: boolean
  readonly host?: boolean
  readonly takenDown?: boolean
  readonly hoursAfter?: number
}

const addPhotos = (db: Db, eventId: string, count: number, over: PhotoOptions = {}): void => {
  const guest = `g-${eventId}`
  db.prepare(
    `INSERT OR IGNORE INTO guests (id, event_id, display_name, joined_at, last_seen_at)
     VALUES (?, ?, 'Invité', ?, ?)`,
  ).run(guest, eventId, iso(0), iso(0))
  const tag = `${String(over.test)}-${String(over.host)}-${String(over.takenDown)}`
  for (let i = 0; i < count; i += 1) {
    const id = `p-${eventId}-${tag}-${i}`
    db.prepare(
      `INSERT INTO photos (id, event_id, author_guest_id, author_user_id, status, content_hash, width, height,
                           byte_size, created_at, is_test, taken_down_at)
       VALUES (?, ?, ?, ?, 'published', ?, 10, 10, 10, ?, ?, ?)`,
    ).run(
      id,
      eventId,
      over.host ? null : guest,
      over.host ? 'user-1' : null,
      `${String(i).padStart(4, '0')}${id}`.padEnd(64, 'x'),
      iso(over.hoursAfter ?? 5 + i),
      over.test ? 1 : 0,
      over.takenDown ? iso(9) : null,
    )
  }
}

describe('SqliteHostFeedbackRepository candidates', () => {
  const NOT_BEFORE = new Date(AT.getTime() - 86_400_000)

  it("reads an owner's evening with the guests' photographs only, the rehearsal's and the host's left out", async () => {
    const db = seededDatabase()
    addClient(db, 'c1', 'user-1')
    addEvent(db, 'e1', 'c1')
    addPhotos(db, 'e1', 11)
    addPhotos(db, 'e1', 3, { test: true })
    addPhotos(db, 'e1', 2, { host: true })
    addPhotos(db, 'e1', 4, { takenDown: true })

    const found = await new SqliteHostFeedbackRepository(db).listCandidates({
      notBefore: NOT_BEFORE,
    })

    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({
      userId: 'user-1',
      clientId: 'c1',
      eventId: 'e1',
      eventSlug: 'e1',
      eventName: 'Event e1',
      status: 'live',
      guestPhotoCount: 11,
      lastPhotoAt: new Date(iso(15)),
      closedAt: null,
      startsAt: null,
    })
    closeDatabase(db)
  })

  it('leaves out an evening never opened, taken down, or of a suspended or closing client', async () => {
    const db = seededDatabase()
    addClient(db, 'c1', 'user-1')
    addClient(db, 'c2', 'user-2', { suspended: true })
    addClient(db, 'c3', 'user-2', { closing: true })
    addEvent(db, 'draft', 'c1', { opened: false })
    addEvent(db, 'down', 'c1', { takenDown: true })
    addEvent(db, 'susp', 'c2')
    addEvent(db, 'closing', 'c3')
    for (const id of ['draft', 'down', 'susp', 'closing']) addPhotos(db, id, 12)

    expect(
      await new SqliteHostFeedbackRepository(db).listCandidates({ notBefore: NOT_BEFORE }),
    ).toEqual([])
    closeDatabase(db)
  })

  it('asks the owners of a client only, never its other members', async () => {
    const db = seededDatabase()
    addClient(db, 'c1', 'user-1')
    db.prepare(
      `INSERT INTO client_members (client_id, user_id, role, granted_at) VALUES ('c1', 'user-2', 'member', ?)`,
    ).run(iso(0))
    addEvent(db, 'e1', 'c1')
    addPhotos(db, 'e1', 12)

    const candidates = await new SqliteHostFeedbackRepository(db).listCandidates({
      notBefore: NOT_BEFORE,
    })
    expect(candidates.map((row) => row.userId)).toEqual(['user-1'])
    expect(
      await new SqliteHostFeedbackRepository(db).listCandidates({
        userId: asUserId('user-2'),
        notBefore: NOT_BEFORE,
      }),
    ).toEqual([])
    closeDatabase(db)
  })

  it('leaves out a disabled account and an evening without any guest photograph', async () => {
    const db = seededDatabase()
    addClient(db, 'c1', 'user-1')
    addEvent(db, 'empty', 'c1')
    addClient(db, 'c2', 'user-2')
    addEvent(db, 'off', 'c2')
    addPhotos(db, 'off', 12)
    db.prepare(`UPDATE users SET disabled_at = ? WHERE id = 'user-2'`).run(iso(1))

    expect(
      await new SqliteHostFeedbackRepository(db).listCandidates({ notBefore: NOT_BEFORE }),
    ).toEqual([])
    closeDatabase(db)
  })

  it('applies the loose bound on the last photograph or the closing, and the account filter', async () => {
    const db = seededDatabase()
    addClient(db, 'c1', 'user-1')
    addClient(db, 'c2', 'user-2')
    addEvent(db, 'old', 'c1')
    addPhotos(db, 'old', 12, { hoursAfter: -100 })
    addEvent(db, 'shut', 'c1', { status: 'closed', closedAt: iso(30) })
    addPhotos(db, 'shut', 12, { hoursAfter: -100 })
    addEvent(db, 'mine', 'c2')
    addPhotos(db, 'mine', 12)
    const repository = new SqliteHostFeedbackRepository(db)

    expect(
      (await repository.listCandidates({ notBefore: NOT_BEFORE })).map((row) => row.eventId),
    ).toEqual(['shut', 'mine'])
    expect(
      (await repository.listCandidates({ userId: asUserId('user-2'), notBefore: NOT_BEFORE })).map(
        (row) => row.eventId,
      ),
    ).toEqual(['mine'])
    closeDatabase(db)
  })
})

describe('SqliteHostFeedbackRepository operator page', () => {
  it('names the client and the evening while they exist', async () => {
    const db = seededDatabase()
    addClient(db, 'client-1', 'user-1')
    addEvent(db, 'event-1', 'client-1')
    const repository = new SqliteHostFeedbackRepository(db)
    await repository.insert(aFeedback())

    const [row] = await repository.listForOperator(10)

    expect(row?.clientName).toBe('Client client-1')
    expect(row).not.toHaveProperty('eventName')
    closeDatabase(db)
  })

  it('survives the purge of its evening, the erasure of its client and the deletion of its account', async () => {
    const db = seededDatabase()
    addClient(db, 'client-1', 'user-1')
    addEvent(db, 'event-1', 'client-1')
    const repository = new SqliteHostFeedbackRepository(db)
    await repository.insert(aFeedback())
    await repository.saveDecision(asUserId('user-1'), {
      choice: 'later',
      eventId: aFeedback().eventId,
      decidedAt: AT,
    })

    db.prepare(`DELETE FROM events WHERE id = 'event-1'`).run()
    db.prepare(`DELETE FROM clients WHERE id = 'client-1'`).run()
    expect(await repository.findById('fb-1')).not.toBeNull()
    db.prepare(`DELETE FROM users WHERE id = 'user-1'`).run()

    expect(await repository.findById('fb-1')).toMatchObject({
      userId: null,
      text: 'Une belle soirée',
    })
    expect(await repository.decisionOf(asUserId('user-1'))).toBeNull()
    closeDatabase(db)
  })
})
