import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AT, anEventSettings } from '../../application/testing/builders'
import {
  MEMBERSHIP_CONTRACT_FIXTURES,
  membershipRepositoryContract,
} from '../../application/testing/contracts/membershipRepositoryContract'
import { asEventId, asUserId } from '../../domain/shared/ids'
import { closeDatabase, openDatabase, type Db } from './connection'
import { migrations } from './migrations'
import { migrate } from './migrator'
import { SqliteMembershipRepository } from './sqliteMembershipRepository'

/**
 * The shared contract, plus the two things it cannot state: the identity columns come
 * from a join over `users`, and both foreign keys are enforced — a membership pointing
 * at an event or an account that does not exist is an authorization hole, not a row.
 */

const WEDDING = asEventId('evt-wedding')
const HOST = asUserId('user-host')
const MOD = asUserId('user-mod')

const migratedDb = (): Db => {
  const db = openDatabase({ path: ':memory:' })
  migrate(db, migrations)
  return db
}

/** `AAAAAA`, `BBBBBB`, … — `events.join_code` is unique across every event. */
const joinCodeFor = (index: number): string => String.fromCodePoint(65 + index).repeat(6)

/**
 * `event_memberships` references both tables, so the contract's events and users must
 * exist before a single grant. The event rows are complete even though this repository
 * never reads them: a half-filled fixture would only fail later, on someone else's test.
 */
const seedFixtures = (db: Db): void => {
  const insertUser = db.prepare(
    `INSERT INTO users (id, email, display_name, password_hash, created_at)
     VALUES (?, ?, ?, ?, ?)`,
  )
  for (const id of MEMBERSHIP_CONTRACT_FIXTURES.userIds) {
    insertUser.run(id, `${id}@example.test`, null, 'hash:un-mot-de-passe-solide', AT.toISOString())
  }

  const insertEvent = db.prepare(
    `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings,
                         quota_bytes, created_at)
     VALUES (?, ?, 'Camille & Sacha', ?, ?, 'live', ?, 1000000000, ?)`,
  )
  MEMBERSHIP_CONTRACT_FIXTURES.eventIds.forEach((id, index) => {
    insertEvent.run(
      id,
      HOST,
      id,
      joinCodeFor(index),
      JSON.stringify(anEventSettings().toProps()),
      AT.toISOString(),
    )
  })
}

/** better-sqlite3 exposes a stable `code`; the message is not part of the contract. */
const sqliteCodeOf = (thrown: unknown): string =>
  thrown instanceof Error && 'code' in thrown && typeof thrown.code === 'string'
    ? thrown.code
    : `not a SqliteError: ${String(thrown)}`

const rejectionOf = async (action: () => Promise<unknown>): Promise<unknown> => {
  try {
    await action()
  } catch (thrown) {
    return thrown
  }
  return new Error('the action resolved instead of rejecting')
}

membershipRepositoryContract('sqlite', async () => {
  const db = migratedDb()
  seedFixtures(db)

  return {
    repo: new SqliteMembershipRepository(db),
    // The column the contract's disabled cases are about. Written here rather than
    // through `SqliteUserRepository` so that the arrangement stays one statement against
    // the fixture rows this file already seeded, and cannot drift into asserting
    // something about a second adapter.
    setDisabled: async (userId, at) => {
      db.prepare<[string | null, string]>(`UPDATE users SET disabled_at = ? WHERE id = ?`).run(
        at === null ? null : at.toISOString(),
        userId,
      )
    },
    dispose: async () => closeDatabase(db),
  }
})

describe('SqliteMembershipRepository', () => {
  let db: Db
  let repo: SqliteMembershipRepository

  beforeEach(() => {
    db = migratedDb()
    seedFixtures(db)
    repo = new SqliteMembershipRepository(db)
  })

  afterEach(() => {
    closeDatabase(db)
  })

  it('changing a role keeps the replies-digest settings of the membership', async () => {
    await repo.grant({ eventId: WEDDING, userId: MOD, role: 'moderator', grantedAt: AT })
    db.prepare(
      `UPDATE event_memberships SET rsvp_digest = 1, rsvp_seen_at = ?, rsvp_digest_at = ?
        WHERE event_id = ? AND user_id = ?`,
    ).run('2026-12-16T09:00:00.000Z', '2026-12-16T10:00:00.000Z', WEDDING, MOD)

    await repo.grant({ eventId: WEDDING, userId: MOD, role: 'cohost', grantedAt: AT })
    await repo.grant({ eventId: WEDDING, userId: MOD, role: 'moderator', grantedAt: AT })

    expect(
      db
        .prepare(
          'SELECT rsvp_digest, rsvp_seen_at, rsvp_digest_at FROM event_memberships WHERE user_id = ?',
        )
        .get(MOD),
    ).toEqual({
      rsvp_digest: 1,
      rsvp_seen_at: '2026-12-16T09:00:00.000Z',
      rsvp_digest_at: '2026-12-16T10:00:00.000Z',
    })
  })

  // ------------------------------------------------------------------- join --

  it('carries the email of each listed member, so the host list names real accounts', async () => {
    await repo.grant({ eventId: WEDDING, userId: MOD, role: 'moderator', grantedAt: AT })

    const members = await repo.listForEvent(WEDDING)

    expect(members.map((member) => member.email)).toEqual(['user-mod@example.test'])
  })

  it('reports a member who never set a display name as null, not as an empty name', async () => {
    await repo.grant({ eventId: WEDDING, userId: MOD, role: 'moderator', grantedAt: AT })

    const members = await repo.listForEvent(WEDDING)

    expect(members.map((member) => member.displayName)).toEqual([null])
  })

  it('carries the display name a member has set', async () => {
    db.prepare(`UPDATE users SET display_name = ? WHERE id = ?`).run('Léa', MOD)
    await repo.grant({ eventId: WEDDING, userId: MOD, role: 'moderator', grantedAt: AT })

    const members = await repo.listForEvent(WEDDING)

    expect(members.map((member) => member.displayName)).toEqual(['Léa'])
  })

  // ------------------------------------------------------------ hostsToNotify --

  it('carries the address, both switches and the digest state of each owner it lists', async () => {
    await repo.grant({ eventId: WEDDING, userId: HOST, role: 'owner', grantedAt: AT })
    db.prepare(`UPDATE users SET mail_rsvp = 0 WHERE id = ?`).run(HOST)
    db.prepare(
      `UPDATE event_memberships SET rsvp_digest = 1, rsvp_digest_at = ? WHERE event_id = ? AND user_id = ?`,
    ).run(AT.toISOString(), WEDDING, HOST)

    expect(await repo.hostsToNotify(WEDDING)).toEqual([
      {
        userId: HOST,
        email: 'user-host@example.test',
        mail: { rsvp: false, event: true },
        rsvpDigest: true,
        rsvpDigestAt: AT,
      },
    ])
  })

  // ----------------------------------------------------------- foreign keys --

  it.each([
    { dangling: 'event', eventId: asEventId('evt-ghost'), userId: MOD },
    { dangling: 'user', eventId: WEDDING, userId: asUserId('user-ghost') },
  ])('refuses a membership whose $dangling does not exist', async ({ eventId, userId }) => {
    const thrown = await rejectionOf(() =>
      repo.grant({ eventId, userId, role: 'moderator', grantedAt: AT }),
    )

    expect(sqliteCodeOf(thrown)).toBe('SQLITE_CONSTRAINT_FOREIGNKEY')
  })

  // ------------------------------------------------------------ corrupt rows --

  it('refuses to hydrate a role outside the two the product defines', async () => {
    await repo.grant({ eventId: WEDDING, userId: MOD, role: 'moderator', grantedAt: AT })
    // The column carries a CHECK, so only a hand-edited database reaches this state —
    // which is what the pragma reproduces. Guessing a role here would either lock a
    // host out of their own event or silently promote a moderator.
    db.pragma('ignore_check_constraints = ON')
    db.prepare(`UPDATE event_memberships SET role = 'admin' WHERE user_id = ?`).run(MOD)

    await expect(repo.roleFor(WEDDING, MOD)).rejects.toThrow()
  })
})
