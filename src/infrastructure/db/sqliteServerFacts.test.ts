import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { aClipJob, aGuest, aUser, anEvent } from '../../application/testing/builders'
import { shapeViolations, field } from '../../domain/site/overviewShape'
import { closeDatabase, type Db } from './connection'
import { SqliteServerFacts, TELEGRAM_LATE_AFTER_MS } from './sqliteServerFacts'
import { migratedDb, revealDatabase, sqliteWorld } from './testing/sqliteSiteWorld'

/**
 * The server monitor's counts (spec 44, 3.3 and 3.4), against a real database. What is planted in
 * every table the reader touches is a distinctive string; what comes out is numbers.
 */

const NOW = new Date('2026-12-17T12:00:00.000Z')
const minutesAgo = (n: number): Date => new Date(NOW.getTime() - n * 60_000)
const PLANT = 'PLANTED-TITLE-ZXQ'

const FACTS_SHAPE = field.object({
  clips: field.object({
    converting: field.count,
    queued: field.count,
    averageSeconds: field.nullable(field.count),
    failed24h: field.count,
  }),
  liveEvents: field.count,
  pushSubscriptions: field.count,
  telegramGroups: field.count,
  telegramLate: field.count,
})

describe('SqliteServerFacts', () => {
  let db: Db
  let reader: SqliteServerFacts

  beforeEach(() => {
    db = migratedDb()
    reader = new SqliteServerFacts(db)
  })
  afterEach(() => closeDatabase(db))

  it('reads zeros and no average from an empty box', async () => {
    expect(await reader.read(NOW)).toEqual({
      clips: { converting: 0, queued: 0, averageSeconds: null, failed24h: 0 },
      liveEvents: 0,
      pushSubscriptions: 0,
      telegramGroups: 0,
      telegramLate: 0,
    })
  })

  describe('the clip queue', () => {
    const plant = async (): Promise<void> => {
      const world = sqliteWorld(db)
      await world.addAccount(aUser({ id: 'host' }))
      await world.addEvent(anEvent({ id: 'evt', ownerId: 'host' }))
      await world.addGuest(aGuest({ id: 'guest-1', eventId: 'evt' }))
      const base = { eventId: 'evt' }
      await world.addClipJob(aClipJob({ ...base, id: 'q1', status: 'queued' }))
      await world.addClipJob(aClipJob({ ...base, id: 'q2', status: 'queued' }))
      await world.addClipJob(aClipJob({ ...base, id: 'r1', status: 'running' }))
      await world.addClipJob(aClipJob({ ...base, id: 'res', status: 'reserved' }))
      await world.addClipJob(
        aClipJob({
          ...base,
          id: 'd1',
          status: 'done',
          createdAt: minutesAgo(70),
          updatedAt: minutesAgo(69),
        }),
      )
      await world.addClipJob(
        aClipJob({
          ...base,
          id: 'd2',
          status: 'done',
          createdAt: minutesAgo(70),
          updatedAt: minutesAgo(68),
        }),
      )
      await world.addClipJob(
        aClipJob({
          ...base,
          id: 'dold',
          status: 'done',
          createdAt: minutesAgo(3000),
          updatedAt: minutesAgo(2000),
        }),
      )
      await world.addClipJob(
        aClipJob({
          ...base,
          id: 'f1',
          status: 'failed',
          createdAt: minutesAgo(90),
          updatedAt: minutesAgo(80),
        }),
      )
      await world.addClipJob(
        aClipJob({
          ...base,
          id: 'fold',
          status: 'failed',
          createdAt: minutesAgo(3000),
          updatedAt: minutesAgo(2000),
        }),
      )
    }

    it('counts what is converting and what waits, leaving out a reservation', async () => {
      await plant()
      const { clips } = await reader.read(NOW)
      expect(clips.converting).toBe(1)
      expect(clips.queued).toBe(2)
    })

    it('averages the seconds the clips of the last day took, and counts only recent failures', async () => {
      await plant()
      const { clips } = await reader.read(NOW)
      expect(clips.averageSeconds).toBe(90)
      expect(clips.failed24h).toBe(1)
    })

    it('reports no average when only failures ended', async () => {
      const world = sqliteWorld(db)
      await world.addAccount(aUser({ id: 'host' }))
      await world.addEvent(anEvent({ id: 'evt', ownerId: 'host' }))
      await world.addGuest(aGuest({ id: 'guest-1', eventId: 'evt' }))
      await world.addClipJob(
        aClipJob({
          eventId: 'evt',
          id: 'f',
          status: 'failed',
          createdAt: minutesAgo(9),
          updatedAt: minutesAgo(8),
        }),
      )
      expect((await reader.read(NOW)).clips).toMatchObject({ averageSeconds: null, failed24h: 1 })
    })
  })

  it("counts the live evenings, and not the operator's own", async () => {
    const world = sqliteWorld(db)
    await world.addAccount(aUser({ id: 'host', email: 'a@example.test' }))
    await world.addAccount(aUser({ id: 'op', email: 'op@example.test', siteRole: 'operator' }))
    await world.addEvent(anEvent({ id: 'e1', ownerId: 'host', slug: 'one', joinCode: 'H7K2QM' }))
    await world.addEvent(
      anEvent({ id: 'e2', ownerId: 'host', slug: 'two', joinCode: 'H7K2QN', status: 'closed' }),
    )
    await world.addEvent(anEvent({ id: 'e3', ownerId: 'op', slug: 'three', joinCode: 'H7K2QP' }))
    expect((await reader.read(NOW)).liveEvents).toBe(1)
  })

  describe('the services', () => {
    beforeEach(() => {
      db.pragma('foreign_keys = OFF')
    })

    const binding = (id: string, channel: string, unbound: string | null): void => {
      db.prepare(
        `INSERT INTO channel_bindings (id, event_id, channel, conversation_ref, conversation_title, bound_at, unbound_at)
         VALUES (?, 'evt', ?, ?, ?, '2026-12-01T00:00:00.000Z', ?)`,
      ).run(id, channel, id, PLANT, unbound)
    }
    const job = (id: string, status: string, availableAt: Date, channel = 'telegram'): void => {
      db.prepare(
        `INSERT INTO channel_media_jobs (id, event_id, binding_id, channel, conversation_ref, message_ref,
           sender_key, sender_name, kind, file_ref, declared_name, status, created_at, available_at, updated_at)
         VALUES (?, 'evt', 'b1', ?, 'c', ?, 'k', ?, 'photo', ?, ?, ?, '2026-12-01T00:00:00.000Z', ?, '2026-12-01T00:00:00.000Z')`,
      ).run(id, channel, id, PLANT, PLANT, PLANT, status, availableAt.toISOString())
    }

    it('counts the Telegram groups still bound, and no other channel', async () => {
      binding('b1', 'telegram', null)
      binding('b2', 'telegram', null)
      binding('b3', 'telegram', '2026-12-10T00:00:00.000Z')
      binding('b4', 'whatsapp', null)
      expect((await reader.read(NOW)).telegramGroups).toBe(2)
    })

    it('counts the media that waited more than five minutes, at the exact edge', async () => {
      binding('b1', 'telegram', null)
      job('late', 'queued', new Date(NOW.getTime() - TELEGRAM_LATE_AFTER_MS))
      job('justDue', 'queued', new Date(NOW.getTime() - TELEGRAM_LATE_AFTER_MS + 1))
      job('running', 'running', minutesAgo(60))
      job('done', 'done', minutesAgo(60))
      job('other', 'queued', minutesAgo(60), 'whatsapp')
      expect((await reader.read(NOW)).telegramLate).toBe(1)
    })

    it('counts the push subscriptions', async () => {
      for (const id of ['p1', 'p2', 'p3']) {
        db.prepare(
          `INSERT INTO push_subscriptions (id, user_id, event_id, endpoint, p256dh, auth, created_at)
           VALUES (?, 'u', 'evt', ?, 'k', 'a', '2026-12-01T00:00:00.000Z')`,
        ).run(id, `https://push.example/${PLANT}/${id}`)
      }
      expect((await reader.read(NOW)).pushSubscriptions).toBe(3)
    })
  })

  it('hands back only numbers, whatever was planted in the tables it reads', async () => {
    db.pragma('foreign_keys = OFF')
    db.prepare(
      `INSERT INTO channel_bindings (id, event_id, channel, conversation_ref, conversation_title, bound_at)
       VALUES ('b1', 'evt', 'telegram', ?, ?, '2026-12-01T00:00:00.000Z')`,
    ).run(PLANT, PLANT)
    db.prepare(
      `INSERT INTO push_subscriptions (id, user_id, event_id, endpoint, p256dh, auth, created_at)
       VALUES ('p1', 'u', 'evt', ?, ?, ?, '2026-12-01T00:00:00.000Z')`,
    ).run(`https://push.example/${PLANT}`, PLANT, PLANT)

    expect(revealDatabase(db)).toContain(PLANT)
    const facts = await reader.read(NOW)
    expect(JSON.stringify(facts)).not.toContain(PLANT)
    expect(shapeViolations(FACTS_SHAPE, facts)).toEqual([])
  })
})
