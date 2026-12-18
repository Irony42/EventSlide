import {
  GUEST_MAIL_CONTRACT_FIXTURES,
  guestMailStoresContract,
} from '../../application/testing/contracts/guestMailStoresContract'
import { aGuestInvite } from '../../application/testing/builders'
import { closeDatabase, openDatabase } from './connection'
import { migrate } from './migrator'
import { migrations } from './migrations'
import { SqliteGuestContactRepository } from './sqliteGuestContactRepository'
import { SqliteGuestInviteRepository } from './sqliteGuestInviteRepository'
import { SqliteGuestMailLedger } from './sqliteGuestMailLedger'
import { SqliteGuestMailThrottle } from './sqliteGuestMailThrottle'
import { SqliteGuestRsvpRepository } from './sqliteGuestRsvpRepository'

const AT = '2027-05-01T10:00:00.000Z'

guestMailStoresContract('sqlite', async () => {
  const db = openDatabase({ path: ':memory:' })
  migrate(db, migrations)
  for (const id of GUEST_MAIL_CONTRACT_FIXTURES.userIds) {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ? || '@example.test', 'hash:x', ?)`,
    ).run(id, id, AT)
  }
  for (const id of GUEST_MAIL_CONTRACT_FIXTURES.eventIds) {
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at)
            VALUES (?, 'user-host', ?, ?, ?, 'live', '{}', 1000000000, ?)`,
    ).run(id, id, id, id, AT)
  }
  const invites = new SqliteGuestInviteRepository(db)
  for (const [index, id] of GUEST_MAIL_CONTRACT_FIXTURES.eventIds.entries()) {
    await invites.create(aGuestInvite({ eventId: id, tokenByte: index + 1 }))
  }
  return {
    rsvps: new SqliteGuestRsvpRepository(db),
    contacts: new SqliteGuestContactRepository(db),
    ledger: new SqliteGuestMailLedger(db),
    throttle: new SqliteGuestMailThrottle(db),
    onReply: () => undefined,
    unsent: async (eventId) => (await invites.findMailSettings(eventId))?.unsentGuestMails ?? 0,
    deleteEvent: async (eventId) => {
      db.prepare(`DELETE FROM events WHERE id = ?`).run(eventId)
    },
    dispose: async () => closeDatabase(db),
  }
})
