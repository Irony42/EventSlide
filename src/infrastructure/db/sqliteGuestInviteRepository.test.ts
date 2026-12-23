import type { GuestInvite } from '../../domain/guestInvites/guestInvite'
import { describe, expect, it } from 'vitest'
import {
  GUEST_INVITE_CONTRACT_FIXTURES,
  guestInviteRepositoryContract,
} from '../../application/testing/contracts/guestInviteRepositoryContract'
import { AT, aGuestInvite } from '../../application/testing/builders'
import { asEventId } from '../../domain/shared/ids'
import { closeDatabase, openDatabase, type Db } from './connection'
import { migrate } from './migrator'
import { migrations } from './migrations'
import { SqliteGuestInviteRepository } from './sqliteGuestInviteRepository'

const ISO_AT = AT.toISOString()

/** The parents the contract's rows point at; `PRAGMA foreign_keys` is ON for every connection. */
const migratedDatabase = (): Db => {
  const db = openDatabase({ path: ':memory:' })
  migrate(db, migrations)
  for (const id of GUEST_INVITE_CONTRACT_FIXTURES.userIds) {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at)
            VALUES (?, ? || '@example.test', 'hash:x', ?)`,
    ).run(id, id, ISO_AT)
  }
  for (const id of GUEST_INVITE_CONTRACT_FIXTURES.eventIds) {
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes,
                           created_at)
            VALUES (?, 'user-host', ?, ?, ?, 'live', '{}', 1000000000, ?)`,
    ).run(id, id, id, id, ISO_AT)
  }
  return db
}

/**
 * The date of an invitation is its event's (spec 54): the contract's fixtures say it on the invitation,
 * so creating one dates its event first.
 */
class DatingRepository extends SqliteGuestInviteRepository {
  constructor(private readonly events: Db) {
    super(events)
  }

  override async create(invite: GuestInvite): Promise<void> {
    dateEvent(this.events, invite)
    await super.create(invite)
  }
}

const dateEvent = (db: Db, { eventId, content }: GuestInvite): void => {
  db.prepare(
    `UPDATE events SET starts_at = ?, ends_at = ?, time_zone = ?, start_time_known = ? WHERE id = ?`,
  ).run(
    content.startsAt?.toISOString() ?? null,
    content.endsAt?.toISOString() ?? null,
    content.timeZone,
    content.startTimeKnown ? 1 : 0,
    eventId,
  )
}

guestInviteRepositoryContract('sqlite', async () => {
  const db = migratedDatabase()
  return { repo: new DatingRepository(db), dispose: async () => closeDatabase(db) }
})

describe('SqliteGuestInviteRepository storage', () => {
  it('stores the switch as 0 or 1, and reads the date from the event, never from its own row', async () => {
    const db = migratedDatabase()
    const invite = aGuestInvite({
      eventId: 'evt-wedding',
      enabled: true,
      startsAt: '2026-12-13T19:00:00+01:00',
      timeZone: 'Europe/Paris',
    })
    const repo = new SqliteGuestInviteRepository(db)
    await repo.create(invite)

    expect(db.prepare(`SELECT enabled FROM guest_invites`).get()).toEqual({ enabled: 1 })
    expect((await repo.findByEvent(invite.eventId))?.content.startsAt).toBeNull()
    dateEvent(db, invite)
    expect((await repo.findByEvent(invite.eventId))?.content).toMatchObject({
      startsAt: new Date('2026-12-13T18:00:00Z'),
      startTimeKnown: true,
      timeZone: 'Europe/Paris',
    })
    closeDatabase(db)
  })

  it('reads a row a later release would have tightened without failing: the piece becomes empty', async () => {
    const db = migratedDatabase()
    db.prepare(
      `INSERT INTO guest_invites (event_id, token, enabled, title, language, updated_at)
       VALUES ('evt-wedding', '7QX0M4TZ2KD9WB3H', 1, ?, 'fr', ?)`,
    ).run('x'.repeat(500), ISO_AT)
    db.prepare(
      `UPDATE events SET time_zone = 'Mars/Olympus', starts_at = ? WHERE id = 'evt-wedding'`,
    ).run('2026-12-13T18:00:00.000Z')

    const read = await new SqliteGuestInviteRepository(db).findByEvent(asEventId('evt-wedding'))

    expect(read?.content).toMatchObject({
      title: null,
      startsAt: new Date('2026-12-13T18:00:00Z'),
      timeZone: 'Europe/Paris',
    })
    closeDatabase(db)
  })

  it('refuses to read a row whose token is corrupt', async () => {
    const db = migratedDatabase()
    db.prepare(
      `INSERT INTO guest_invites (event_id, token, enabled, language, updated_at)
       VALUES ('evt-wedding', 'short', 0, 'fr', ?)`,
    ).run(ISO_AT)

    await expect(
      new SqliteGuestInviteRepository(db).findByEvent(asEventId('evt-wedding')),
    ).rejects.toThrow(/corrupt token/)
    closeDatabase(db)
  })
})

describe('SqliteGuestInviteRepository change tracking', () => {
  it.each([
    ['not JSON', 'not json'],
    ['a JSON of the wrong shape', '{"startsLocal":3}'],
  ])(
    'takes a baseline that is %s for "none yet": never an error, never a false change',
    async (_n, raw) => {
      const db = migratedDatabase()
      const repo = new SqliteGuestInviteRepository(db)
      await repo.create(aGuestInvite({ eventId: 'evt-wedding' }))
      db.pragma('ignore_check_constraints = ON')
      db.prepare(`UPDATE guest_invites SET mailed_details = ?`).run(raw)

      expect((await repo.findChangeState(asEventId('evt-wedding')))?.mailedDetails).toBeNull()
      closeDatabase(db)
    },
  )
})
