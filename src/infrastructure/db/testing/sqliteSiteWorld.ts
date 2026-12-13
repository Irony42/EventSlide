import type { SiteWorld } from '../../../application/testing/fakeSiteOverview'
import { openDatabase, type Db } from '../connection'
import { migrations } from '../migrations'
import { migrate } from '../migrator'
import { SqliteClientRepository } from '../sqliteClientRepository'
import { SqliteClipJobRepository } from '../sqliteClipJobRepository'
import { SqliteEventRepository } from '../sqliteEventRepository'
import { SqliteGuestRepository } from '../sqliteGuestRepository'
import { SqliteMissionRepository } from '../sqliteMissionRepository'
import { SqlitePhotoRepository } from '../sqlitePhotoRepository'
import { SqliteSignupRepository } from '../sqliteSignupRepository'
import { SqliteUserRepository } from '../sqliteUserRepository'

/** A migrated in-memory database. */
export const migratedDb = (): Db => {
  const db = openDatabase({ path: ':memory:' })
  migrate(db, migrations)
  return db
}

/**
 * Every row of every table, as one string. Not through any repository: it is how a test
 * proves that what it planted was really written, whatever the overview reads.
 */
export const revealDatabase = (db: Db): string => {
  const tables = db
    .prepare<[], { name: string }>(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`,
    )
    .all()
  return JSON.stringify(
    tables.map((table) => ({
      table: table.name,
      rows: db.prepare(`SELECT * FROM "${table.name}"`).all(),
    })),
  )
}

/**
 * A world over `db`, written through the repositories the product itself uses.
 *
 * Not hand-written `INSERT`s: the operator's overview must read what the product actually
 * writes, and a fixture that bypassed the repositories could plant a row the product can
 * never produce. What the contract plants is everything a client and a guest write — names,
 * slugs, join codes, captions, guests, prompts, display names, hashes.
 */
export const sqliteWorld = (db: Db): SiteWorld => {
  const users = new SqliteUserRepository(db)
  const clients = new SqliteClientRepository(db)
  const events = new SqliteEventRepository(db)
  const guests = new SqliteGuestRepository(db)
  const missions = new SqliteMissionRepository(db)
  const photos = new SqlitePhotoRepository(db)
  const clipJobs = new SqliteClipJobRepository(db)
  const signups = new SqliteSignupRepository(db)

  return {
    addAccount: (user) => users.save(user),
    addClient: (client) => clients.save(client),
    addClientMember: (membership) => clients.grantMember(membership),
    addEvent: (event) => events.save(event),
    addGuest: (guest) => guests.save(guest),
    addMission: (mission) => missions.save(mission),
    addPhoto: (photo) => photos.save(photo),
    // `save` is update-only; a row comes into being through `stage`, with limits nothing in
    // a fixture world should trip, so the status the fixture states is the status stored.
    addClipJob: async (job) => {
      await clipJobs.stage(job, {
        quotaBytes: Number.MAX_SAFE_INTEGER,
        maxQueuedClips: Number.MAX_SAFE_INTEGER,
        maxQueuedClipsPerEvent: Number.MAX_SAFE_INTEGER,
      })
    },
    // The road the product takes: admitted with its token, confirmed with that token, then, for a
    // request that opened a client, claimed by the confirmation and finalised (mode `open`).
    addSignup: async ({ request, token, confirmedAt, opened }) => {
      const admitted = await signups.admit({
        request,
        token,
        now: request.createdAt,
        maxPerDay: Number.MAX_SAFE_INTEGER,
      })
      if (admitted.outcome !== 'created')
        throw new Error(`signup not admitted: ${admitted.outcome}`)
      const confirmed = await signups.confirm({
        tokenDigest: token.tokenDigest,
        now: confirmedAt,
        outcome: opened === null ? 'pending' : 'approving',
      })
      if (confirmed.kind !== 'confirmed') throw new Error(`signup not confirmed: ${confirmed.kind}`)
      if (opened === null) return
      const finalized = await signups.finalize(request.id, {
        decidedBy: null,
        clientId: opened,
        invitationTokenId: null,
        now: confirmedAt,
        claimedAt: confirmedAt,
      })
      if (!finalized) throw new Error('signup not finalized')
    },
  }
}
