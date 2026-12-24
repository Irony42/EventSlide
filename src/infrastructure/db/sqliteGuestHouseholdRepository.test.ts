import { describe, expect, it } from 'vitest'
import {
  GUEST_HOUSEHOLD_CONTRACT_FIXTURES,
  guestHouseholdRepositoryContract,
} from '../../application/testing/contracts/guestHouseholdRepositoryContract'
import { HOUSEHOLD_AT, aHousehold } from '../../domain/guestRsvps/testing/householdFixtures'
import { asEventId } from '../../domain/shared/ids'
import { closeDatabase, openDatabase, type Db } from './connection'
import { migrate } from './migrator'
import { migrations } from './migrations'
import { SqliteGuestHouseholdRepository } from './sqliteGuestHouseholdRepository'

const ISO_AT = HOUSEHOLD_AT.toISOString()

/** The parents the contract's rows point at; `PRAGMA foreign_keys` is ON for every connection. */
const migratedDatabase = (): Db => {
  const db = openDatabase({ path: ':memory:' })
  migrate(db, migrations)
  for (const id of GUEST_HOUSEHOLD_CONTRACT_FIXTURES.userIds) {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at)
            VALUES (?, ? || '@example.test', 'hash:x', ?)`,
    ).run(id, id, ISO_AT)
  }
  for (const id of GUEST_HOUSEHOLD_CONTRACT_FIXTURES.eventIds) {
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes,
                           created_at)
            VALUES (?, 'user-host', ?, ?, ?, 'live', '{}', 1000000000, ?)`,
    ).run(id, id, id, id, ISO_AT)
  }
  return db
}

guestHouseholdRepositoryContract('sqlite', async () => {
  const db = migratedDatabase()
  return {
    repo: new SqliteGuestHouseholdRepository(db),
    setEventDates: async (eventId, dates) => {
      db.prepare(
        `UPDATE events SET closed_at = ?, starts_at = ?, date_saved_at = ? WHERE id = ?`,
      ).run(
        dates.closedAt?.toISOString() ?? null,
        dates.startsAt?.toISOString() ?? null,
        dates.dateSavedAt?.toISOString() ?? null,
        eventId,
      )
      db.prepare(`DELETE FROM guest_invites WHERE event_id = ?`).run(eventId)
      db.prepare(
        `INSERT INTO guest_invites (event_id, token, enabled, language, updated_at)
              VALUES (?, ?, 1, 'fr', ?)`,
      ).run(eventId, eventId.padEnd(16, '0').toUpperCase(), ISO_AT)
    },
    seedReply: async (eventId, id, householdId) => {
      db.prepare(
        `INSERT INTO guest_rsvps (id, event_id, household_id, name, answer, source, created_at, updated_at)
         VALUES (?, ?, ?, 'Léa', 'no', 'household', ?, ?)`,
      ).run(id, eventId, householdId, ISO_AT, ISO_AT)
    },
    replyHousehold: async (eventId, id) =>
      db
        .prepare<[string, string], { household_id: string | null }>(
          `SELECT household_id FROM guest_rsvps WHERE event_id = ? AND id = ?`,
        )
        .get(eventId, id)?.household_id,
    dispose: async () => closeDatabase(db),
  }
})

describe('SqliteGuestHouseholdRepository storage', () => {
  it('stores instants as ISO UTC text and the token in the clear', async () => {
    const db = migratedDatabase()
    const repo = new SqliteGuestHouseholdRepository(db)
    await repo.addAll(asEventId('evt-wedding'), [aHousehold({ eventId: 'evt-wedding' })])
    await repo.markReminded(
      asEventId('evt-wedding'),
      aHousehold().id,
      new Date('2026-11-24T08:00:00.000Z'),
    )

    expect(
      db
        .prepare(`SELECT token, created_at, updated_at, reminded_at, moments FROM guest_households`)
        .get(),
    ).toEqual({
      token: '7QX0M4TZ2KD9WB3H',
      created_at: ISO_AT,
      updated_at: '2026-11-24T08:00:00.000Z',
      reminded_at: '2026-11-24T08:00:00.000Z',
      moments: null,
    })
    closeDatabase(db)
  })

  it('stores the moments as a JSON list of ids, NULL for all of them', async () => {
    const db = migratedDatabase()
    const repo = new SqliteGuestHouseholdRepository(db)
    const household = aHousehold({ eventId: 'evt-wedding' })
    await repo.addAll(asEventId('evt-wedding'), [household])
    expect(db.prepare(`SELECT moments FROM guest_households`).get()).toEqual({ moments: null })

    await repo.update(
      household.withInput({ name: 'Les Martin', places: 3 }, HOUSEHOLD_AT, ['aaaaaaaa']),
    )

    expect(db.prepare(`SELECT moments FROM guest_households`).get()).toEqual({
      moments: '["aaaaaaaa"]',
    })
    closeDatabase(db)
  })

  it('reads a malformed list of moments as all of them, never failing', async () => {
    const db = migratedDatabase()
    const repo = new SqliteGuestHouseholdRepository(db)
    await repo.addAll(asEventId('evt-wedding'), [aHousehold({ eventId: 'evt-wedding' })])

    db.pragma('ignore_check_constraints = ON')
    db.prepare(`UPDATE guest_households SET moments = 'not json'`).run()
    const [household] = await repo.listByEvent(asEventId('evt-wedding'))

    expect(household?.moments).toBeNull()
    closeDatabase(db)
  })

  it('refuses to read a row whose token is not one, rather than invent a household', async () => {
    const db = migratedDatabase()
    const repo = new SqliteGuestHouseholdRepository(db)
    await repo.addAll(asEventId('evt-wedding'), [aHousehold({ eventId: 'evt-wedding' })])
    db.prepare(`UPDATE guest_households SET token = 'UUUUUUUUUUUUUUUU'`).run()

    await expect(repo.listByEvent(asEventId('evt-wedding'))).rejects.toThrow(/malformed token/)
    closeDatabase(db)
  })

  it('goes with its event: deleting the event deletes its households', async () => {
    const db = migratedDatabase()
    await new SqliteGuestHouseholdRepository(db).addAll(asEventId('evt-wedding'), [
      aHousehold({ eventId: 'evt-wedding' }),
    ])

    db.prepare(`DELETE FROM events WHERE id = 'evt-wedding'`).run()

    expect(db.prepare(`SELECT COUNT(*) AS n FROM guest_households`).get()).toEqual({ n: 0 })
    closeDatabase(db)
  })
})
