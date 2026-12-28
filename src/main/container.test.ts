import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import request from '../interface/http/testing/request'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { asEventId, asGuestId, asUserId } from '../domain/shared/ids'
import { loadConfig } from '../infrastructure/config/env'
import { closeDatabase, openDatabase, type Db } from '../infrastructure/db/connection'
import type { Event } from '../domain/events/event'
import { migrations } from '../infrastructure/db/migrations'
import { migrate, status } from '../infrastructure/db/migrator'
import { anAuditEntry, anEvent, anEventSettings, aPhoto } from '../application/testing/builders'
import { SqliteAuditLog } from '../infrastructure/db/sqliteAuditLog'
import { SqliteEventRepository } from '../infrastructure/db/sqliteEventRepository'
import { SqlitePhotoRepository } from '../infrastructure/db/sqlitePhotoRepository'
import { createContainer, type Container } from './container'
import { migratedDb, writeMigratedDatabase } from '../infrastructure/db/testing/migratedDatabase'
import { appVersion } from './version'
import type { OutgoingMail } from '../application/ports/mailer'
import { decodeBase32 } from '../domain/users/base32'
import { EmailAddress } from '../domain/users/emailAddress'
import { totpStepAt } from '../domain/users/totp'
import { nodeTotpEngine } from '../infrastructure/crypto/nodeTotpEngine'
import { parseMessage, startSmtpSink, type SmtpSink } from '../infrastructure/mail/testing/smtpSink'
import { CSRF_COOKIE, CSRF_HEADER } from '../interface/http/middleware/csrf'
import { captureDescriptorOutputWhile } from '../infrastructure/logging/testing/captureOutput'
import { utimes } from 'node:fs/promises'
import { createFsMediaStore } from '../infrastructure/media/fsMediaStore'
import { mediaObjectPath } from '../infrastructure/media/mediaLayout'
import { ContentHash } from '../domain/photos/contentHash'

/**
 * Writes an event into a database that is **behind** the schema, which is what an upgrade test
 * starts from: the box as it was before the migration under test.
 *
 * `SqliteEventRepository` cannot be built on such a database. It prepares its statements at
 * construction, and its byte sum (`eventHoldingBytesSum`, one expression for every reader of "what
 * an event holds") reads every table that holds bytes, so a table a later migration adds (the voice
 * messages' of 032) makes the constructor throw on a database that predates it. The event is
 * therefore saved through the repository on a database at the head, and its row is copied across
 * by the columns the old table has: the repository stays the one place that knows how an event is
 * written, and the old database stays at the version the test is about.
 */
const seedEventOnto = async (old: Db, event: Event): Promise<void> => {
  const head = migratedDb()
  try {
    const owner = event.toProps().ownerId
    head
      .prepare(
        `INSERT INTO users (id, email, password_hash, created_at)
              VALUES (?, 'hote@example.test', 'hash:x', '2026-06-20T11:00:00.000Z')`,
      )
      .run(owner)
    await new SqliteEventRepository(head).save(event)

    const row = head.prepare<[], Record<string, unknown>>(`SELECT * FROM events`).get()
    if (row === undefined) throw new Error('the event was not written')
    const oldColumns = new Set(
      old
        .prepare<[], { readonly name: string }>(`PRAGMA table_info(events)`)
        .all()
        .map((column) => column.name),
    )
    const columns = Object.keys(row).filter((name) => oldColumns.has(name))
    old
      .prepare(
        `INSERT INTO events (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
      )
      .run(...columns.map((name) => row[name]))
  } finally {
    closeDatabase(head)
  }
}

/**
 * The one line of `SITE_ADMIN` that no other test reaches: the composition root handing
 * the parsed switch to the HTTP layer.
 *
 * `env.test.ts` proves the variable parses and `siteAdminMode.test.ts` proves what
 * `buildServer` does with `HttpConfig.siteAdmin`, but the harness there builds its own
 * `HttpConfig`. So `siteAdmin: false` written into `container.ts` by mistake — or the
 * wrong field of `AppConfig` — left every one of those green on a box where `SITE_ADMIN=on`
 * mounted nothing. Omitting the field is a type error; a wrong value was not, until this.
 *
 * The same boot is where the other half of the switch's promise lives: it decides how much
 * surface exists, never what the database looks like, so both modes apply every migration
 * and a box that turns it on later finds the schema it needs already there.
 *
 * A real container over a throwaway SQLite file and media root, because that is the
 * object under test. Its timers are built and never started here — `index.ts` starts
 * them — so nothing runs behind the requests and the ledger reads.
 */

/**
 * Moves the clock on by five whole milliseconds. The credentials epoch has the resolution of a
 * millisecond, and a person does not sign in and change a password inside one. Real time cannot
 * promise that (a fixed `setTimeout` can fire early, and a loop on the clock is only as fast as the
 * machine), so the describes that need the ordering freeze `Date` with `freezeTheClock` and step it
 * here. Only `Date` is faked: the timers, the sockets and the database run on real time.
 */
const aMomentLater = async (): Promise<void> => {
  vi.advanceTimersByTime(5)
  await Promise.resolve()
}

/**
 * Call it from a `beforeEach`; the `afterEach` of the describe hands the real clock back. `Date` is
 * frozen for every test of those describes, so a test that needs real elapsed time (an expiry, a
 * rate window) must step it with `aMomentLater` instead of waiting.
 */
const freezeTheClock = (): void => {
  vi.useFakeTimers({ toFake: ['Date'] })
}

/** Under the namespace, and reserved by its spelling: no route will ever claim it. */
const NEVER_A_SITE_ROUTE = '/api/site/__never-a-route__'

let workDir: string | null = null
let container: Container | null = null

/**
 * A box over a throwaway directory. Its database starts as a copy at the head of the schema, so
 * the boot has no migration to apply; `fromEmpty` is for a case about what the boot migrates.
 */
const boot = async (
  source: Record<string, string>,
  { fromEmpty = false }: { readonly fromEmpty?: boolean } = {},
): Promise<Container> => {
  workDir = await mkdtemp(join(tmpdir(), 'eventslide-container-'))
  if (!fromEmpty) await writeMigratedDatabase(join(workDir, 'eventslide.sqlite'))
  container = await createContainer(
    loadConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'fatal',
      DATABASE_PATH: join(workDir, 'eventslide.sqlite'),
      MEDIA_ROOT: join(workDir, 'media'),
      // A configured path that does not exist is a refusal rather than a search, so the
      // boot answers "no encoder" without spawning anything. Video is not the subject.
      FFMPEG_PATH: join(workDir, 'no-ffmpeg-here'),
      FFPROBE_PATH: join(workDir, 'no-ffprobe-here'),
      ...source,
    }),
  )
  return container
}

afterEach(async () => {
  await container?.dispose()
  container = null
  if (workDir !== null) await rm(workDir, { recursive: true, force: true })
  workDir = null
})

describe('createContainer: SITE_ADMIN reaches the HTTP layer', () => {
  it('mounts no operator namespace on a box that never set it', async () => {
    const { app } = await boot({})

    const response = await request(app).get(NEVER_A_SITE_ROUTE)

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('route.notFound')
  })

  it('mounts the operator namespace behind requireOperator when SITE_ADMIN=on', async () => {
    const { app } = await boot({ SITE_ADMIN: 'on' })

    const response = await request(app).get(NEVER_A_SITE_ROUTE)

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('auth.required')
  })
})

describe('createContainer: readiness reaches the real health check (P4-06)', () => {
  /**
   * `server.test.ts`'s own shutdown tests build a `MutableHealthChecks` through
   * `buildServerHarness()`, a path that never calls `createContainer` — so a mistake in
   * *this* file's wiring (the wrong field read, `isShuttingDown: () => false`, a typo in
   * the key `buildServer` is handed) would leave every one of those green. This is the
   * one place that boots a real container and drives `container.readiness` and
   * `/api/ready` through the same object `main/index.ts` actually gets back.
   */
  it('answers /api/ready 200 until container.readiness.markShuttingDown() flips it to 503', async () => {
    const { app, readiness } = await boot({})

    const before = await request(app).get('/api/ready')
    expect(before.status).toBe(200)
    expect(before.body.status).toBe('ready')

    readiness.markShuttingDown()

    const after = await request(app).get('/api/ready')
    expect(after.status).toBe(503)
    expect(after.body.error.code).toBe('service.notReady')
  })
})

/**
 * The same shape of gap `SITE_ADMIN` above exists for: `config.realtime.maxSubscribersPerEvent`
 * reaching `createInMemoryEventBus` is one line in `container.ts`
 * (`createInMemoryEventBus({ logger, maxSubscribersPerEvent: ... })`), and nothing elsewhere
 * proves that line is still there. `env.test.ts` only proves the variable parses;
 * `inMemoryEventBus.test.ts` hands the adapter its cap directly, bypassing the container
 * entirely; and `streamRoutes.test.ts` covers the two *HTTP* concurrency ceilings
 * (`MAX_STREAMS_PER_CLIENT`/`MAX_STREAMS_TOTAL`) through a real container but never this
 * one, which lives one level lower, in the bus itself. A real socket is unavoidable here:
 * the bus's own refusal is what the SSE route answers before a single header is written,
 * and that can only be observed by actually holding a connection open.
 */
describe('createContainer: MAX_SUBSCRIBERS_PER_EVENT reaches the event bus', () => {
  const openRaw = (port: number, path: string): Promise<http.IncomingMessage> =>
    new Promise((resolve, reject) => {
      const req = http.get({ port, path }, resolve)
      req.on('error', reject)
    })

  it('refuses a second subscriber to the same event once the configured cap is reached', async () => {
    const { app, db } = await boot({ MAX_SUBSCRIBERS_PER_EVENT: '1' })

    const now = new Date().toISOString()
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at) VALUES ('user-host', 'host@example.test', 'hash:x', ?)`,
    ).run(now)
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at)
            VALUES ('event-1', 'user-host', 'Test', 'mariage', 'H7K2QM', 'live', ?, 1000000000, ?)`,
    ).run(JSON.stringify(anEventSettings().toProps()), now)

    const server = http.createServer(app)
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const port = (server.address() as AddressInfo).port

    try {
      const first = await openRaw(port, '/api/events/mariage/stream')
      expect(first.statusCode).toBe(200)

      const second = await openRaw(port, '/api/events/mariage/stream')
      const body: Buffer[] = []
      await new Promise<void>((resolve) => {
        second.on('data', (chunk: Buffer) => body.push(chunk))
        second.on('end', resolve)
      })

      expect(second.statusCode).toBe(503)
      expect(JSON.parse(Buffer.concat(body).toString('utf8'))).toMatchObject({
        error: { code: 'service.notReady' },
      })

      first.destroy()
      second.destroy()
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })
})

describe('createContainer: the open walls reach the wall remote (spec 40, 2.8)', () => {
  it('says one screen is open once a wall stream is held, and none once it is closed', async () => {
    const { app, db, usecases } = await boot({})
    const now = new Date().toISOString()
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at) VALUES ('user-host', 'host@example.test', 'hash:x', ?)`,
    ).run(now)
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at)
            VALUES ('event-1', 'user-host', 'Test', 'mariage', 'H7K2QM', 'live', ?, 1000000000, ?)`,
    ).run(JSON.stringify(anEventSettings().toProps()), now)
    db.prepare(
      `INSERT INTO event_memberships (event_id, user_id, role, granted_at) VALUES ('event-1', 'user-host', 'owner', ?)`,
    ).run(now)
    const screens = async (): Promise<number | null> => {
      const read = await usecases.getWallRemote({
        eventId: asEventId('event-1'),
        actorId: asUserId('user-host'),
      })
      return read.ok ? read.value.screens : null
    }
    expect(await screens()).toBe(0)

    const server = http.createServer(app)
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const port = (server.address() as AddressInfo).port
    try {
      const wall = await new Promise<http.IncomingMessage>((resolve, reject) => {
        const req = http.get({ port, path: '/api/events/mariage/stream' }, resolve)
        req.on('error', reject)
      })
      expect(wall.statusCode).toBe(200)
      expect(await screens()).toBe(1)

      wall.destroy()
      await vi.waitFor(async () => expect(await screens()).toBe(0))
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })
})

describe('createContainer: SITE_ADMIN decides surface, never schema', () => {
  it.each(['off', 'on'] as const)(
    'applies every migration with SITE_ADMIN=%s, so turning it on later needs no other schema',
    async (mode) => {
      const { db } = await boot({ SITE_ADMIN: mode }, { fromEmpty: true })

      expect(status(db, migrations).applied.map((row) => row.id)).toEqual(
        migrations.map((migration) => migration.id),
      )
    },
  )
})

/**
 * Migration 029 (spec 21) on a database that is at 028 and already holds an evening: the box that
 * upgrades with a live event on it, in both modes of `SITE_ADMIN` (which decides surface, never
 * schema). The table appears empty, the event and its account are untouched, the schema's own
 * guards answer, and the wall of the existing event serves an announcement written afterwards
 * only inside its window.
 */
describe('createContainer: migration 029 on a database at 028', () => {
  const SLUG = 'mariage-existant'
  const EVENT_ID = 'evt-existing'
  const HOUR = 3_600_000

  it.each(['off', 'on'] as const)(
    'adds event_announcements to a populated 028 database with SITE_ADMIN=%s, and keeps what was there',
    async (mode) => {
      workDir = await mkdtemp(join(tmpdir(), 'eventslide-container-'))
      const databasePath = join(workDir, 'eventslide.sqlite')
      const old = openDatabase({ path: databasePath })
      migrate(
        old,
        migrations.filter((migration) => migration.id < 29),
      )
      old
        .prepare(
          `INSERT INTO users (id, email, password_hash, created_at)
                VALUES ('u-host', 'hote@example.test', 'hash:x', '2026-06-20T11:00:00.000Z')`,
        )
        .run()
      await seedEventOnto(
        old,
        anEvent({
          id: EVENT_ID,
          ownerId: 'u-host',
          slug: SLUG,
          joinCode: 'H7K2QM',
          status: 'live',
        }),
      )
      expect(
        old
          .prepare<[], { readonly name: string }>(
            `SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'event_announcements'`,
          )
          .all(),
      ).toEqual([])
      closeDatabase(old)

      container = await createContainer(
        loadConfig({
          NODE_ENV: 'test',
          LOG_LEVEL: 'fatal',
          DATABASE_PATH: databasePath,
          MEDIA_ROOT: join(workDir, 'media'),
          FFMPEG_PATH: join(workDir, 'no-ffmpeg-here'),
          FFPROBE_PATH: join(workDir, 'no-ffprobe-here'),
          SITE_ADMIN: mode,
        }),
      )
      const { db, app } = container

      expect(status(db, migrations).applied.map((row) => row.id)).toContain(29)
      expect(db.prepare('SELECT COUNT(*) AS n FROM event_announcements').get()).toEqual({ n: 0 })
      expect(db.prepare('SELECT slug FROM events').all()).toEqual([{ slug: SLUG }])
      expect(
        (await request(app).get(`/api/events/${SLUG}/wall`)).body.announcements,
      ).toBeUndefined()

      const insert = db.prepare(
        `INSERT INTO event_announcements
                (id, event_id, text, at, kind, duration_seconds, countdown_seconds, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      const soon = new Date(Date.now() + HOUR).toISOString()
      expect(() =>
        insert.run('a-bad', EVENT_ID, 'Buffet', soon, 'discreet', 900, 300, soon),
      ).toThrow(/CHECK constraint failed/)
      insert.run('a-ok', EVENT_ID, 'Demande en mariage', soon, 'fullscreen', 30, 300, soon)

      const wall = await request(app).get(`/api/events/${SLUG}/wall`)
      expect(wall.body.announcements.items).toEqual([])
      expect(JSON.stringify(wall.body)).not.toContain('Demande en mariage')
    },
  )
})

/**
 * Migration 030 (spec 22) on a database that is at 029 and already holds a closed album: the box
 * that upgrades with an album on it, in both modes of `SITE_ADMIN`. The table appears empty, the
 * event is untouched, the schema's own guards answer, the row goes with its event, and on a box with
 * no relay the sweep sends nothing and notes nothing.
 */
describe('createContainer: migration 030 on a database at 029', () => {
  const SLUG = 'mariage-existant'
  const EVENT_ID = 'evt-existing'

  it.each(['off', 'on'] as const)(
    'adds event_purge_notices to a populated 029 database with SITE_ADMIN=%s, and keeps what was there',
    async (mode) => {
      workDir = await mkdtemp(join(tmpdir(), 'eventslide-container-'))
      const databasePath = join(workDir, 'eventslide.sqlite')
      const old = openDatabase({ path: databasePath })
      migrate(
        old,
        migrations.filter((migration) => migration.id < 30),
      )
      old
        .prepare(
          `INSERT INTO users (id, email, password_hash, created_at)
                VALUES ('u-host', 'hote@example.test', 'hash:x', '2026-06-20T11:00:00.000Z')`,
        )
        .run()
      const closedAt = new Date(Date.now() - 24 * 3_600_000)
      await seedEventOnto(
        old,
        anEvent({
          id: EVENT_ID,
          ownerId: 'u-host',
          slug: SLUG,
          joinCode: 'H7K2QM',
          status: 'closed',
          closedAt,
          settings: { retentionDays: 2 },
        }),
      )
      expect(
        old
          .prepare<[], { readonly name: string }>(
            `SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'event_purge_notices'`,
          )
          .all(),
      ).toEqual([])
      closeDatabase(old)

      container = await createContainer(
        loadConfig({
          NODE_ENV: 'test',
          LOG_LEVEL: 'fatal',
          DATABASE_PATH: databasePath,
          MEDIA_ROOT: join(workDir, 'media'),
          FFMPEG_PATH: join(workDir, 'no-ffmpeg-here'),
          FFPROBE_PATH: join(workDir, 'no-ffprobe-here'),
          SITE_ADMIN: mode,
        }),
      )
      const { db } = container

      expect(status(db, migrations).applied.map((row) => row.id)).toContain(30)
      expect(db.prepare('SELECT COUNT(*) AS n FROM event_purge_notices').get()).toEqual({ n: 0 })
      expect(db.prepare('SELECT slug FROM events').all()).toEqual([{ slug: SLUG }])

      // The schema's own guards: only the three thresholds, and the row follows its event.
      const insert = db.prepare(
        'INSERT INTO event_purge_notices (event_id, level, sent_at) VALUES (?, ?, ?)',
      )
      expect(() => insert.run(EVENT_ID, 7, closedAt.toISOString())).toThrow(
        /CHECK constraint failed/,
      )
      insert.run(EVENT_ID, 1, closedAt.toISOString())
      expect(() => insert.run('evt-nobody', 1, closedAt.toISOString())).toThrow(/FOREIGN KEY/)
      db.prepare('DELETE FROM event_purge_notices').run()

      // No relay on this box: the album goes in a day, and nothing is sent or noted.
      const report = await container.usecases.sweepPurgeNotices()
      expect(report).toEqual({ noticed: [], sent: 0, unsent: 0, failed: [] })
      expect(db.prepare('SELECT COUNT(*) AS n FROM event_purge_notices').get()).toEqual({ n: 0 })

      insert.run(EVENT_ID, 3, closedAt.toISOString())
      db.prepare('DELETE FROM events WHERE id = ?').run(EVENT_ID)
      expect(db.prepare('SELECT COUNT(*) AS n FROM event_purge_notices').get()).toEqual({ n: 0 })
    },
  )
})

/**
 * Migration 031 (spec 22) on a database that is at 030 and already holds a closed album, in both
 * modes of `SITE_ADMIN`: the tables appear empty, the event is untouched, the schema's own guards
 * answer (a status outside the five, a code that is not one, a request for an event that is not
 * there), and both rows go with their event, which is how the purge reaches them.
 */
describe('createContainer: migration 031 on a database at 030', () => {
  const SLUG = 'mariage-existant'
  const EVENT_ID = 'evt-existing'

  it.each(['off', 'on'] as const)(
    'adds event_exports and event_export_requests to a populated 030 database with SITE_ADMIN=%s, and keeps what was there',
    async (mode) => {
      workDir = await mkdtemp(join(tmpdir(), 'eventslide-container-'))
      const databasePath = join(workDir, 'eventslide.sqlite')
      const old = openDatabase({ path: databasePath })
      migrate(
        old,
        migrations.filter((migration) => migration.id < 31),
      )
      old
        .prepare(
          `INSERT INTO users (id, email, password_hash, created_at)
                VALUES ('u-host', 'hote@example.test', 'hash:x', '2026-06-20T11:00:00.000Z')`,
        )
        .run()
      const closedAt = new Date(Date.now() - 24 * 3_600_000)
      await seedEventOnto(
        old,
        anEvent({
          id: EVENT_ID,
          ownerId: 'u-host',
          slug: SLUG,
          joinCode: 'H7K2QM',
          status: 'closed',
          closedAt,
          settings: { retentionDays: 30 },
        }),
      )
      expect(
        old
          .prepare<[], { readonly name: string }>(
            `SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'event_export%'`,
          )
          .all(),
      ).toEqual([])
      closeDatabase(old)

      container = await createContainer(
        loadConfig({
          NODE_ENV: 'test',
          LOG_LEVEL: 'fatal',
          DATABASE_PATH: databasePath,
          MEDIA_ROOT: join(workDir, 'media'),
          FFMPEG_PATH: join(workDir, 'no-ffmpeg-here'),
          FFPROBE_PATH: join(workDir, 'no-ffprobe-here'),
          SITE_ADMIN: mode,
        }),
      )
      const { db } = container

      expect(status(db, migrations).applied.map((row) => row.id)).toContain(31)
      expect(db.prepare('SELECT COUNT(*) AS n FROM event_exports').get()).toEqual({ n: 0 })
      expect(db.prepare('SELECT COUNT(*) AS n FROM event_export_requests').get()).toEqual({ n: 0 })
      expect(db.prepare('SELECT slug FROM events').all()).toEqual([{ slug: SLUG }])

      const at = closedAt.toISOString()
      const insert = db.prepare(
        'INSERT INTO event_exports (event_id, status, requested_at) VALUES (?, ?, ?)',
      )
      expect(() => insert.run(EVENT_ID, 'finished', at)).toThrow(/CHECK constraint failed/)
      expect(() => insert.run('evt-nobody', 'queued', at)).toThrow(/FOREIGN KEY/)
      insert.run(EVENT_ID, 'queued', at)
      expect(() =>
        db
          .prepare('UPDATE event_exports SET failure = ? WHERE event_id = ?')
          .run('a sentence', EVENT_ID),
      ).toThrow(/CHECK constraint failed/)
      db.prepare('INSERT INTO event_export_requests (event_id, requested_at) VALUES (?, ?)').run(
        EVENT_ID,
        at,
      )

      // The worker is on and nothing is queued by itself: a box that upgrades prepares no archive
      // for an album nobody asked about.
      db.prepare('DELETE FROM event_exports').run()
      expect(await container.albumExportWorker?.runOnce()).toMatchObject({ status: 'completed' })
      expect(db.prepare('SELECT COUNT(*) AS n FROM event_exports').get()).toEqual({ n: 0 })

      insert.run(EVENT_ID, 'queued', at)
      db.prepare('DELETE FROM events WHERE id = ?').run(EVENT_ID)
      expect(db.prepare('SELECT COUNT(*) AS n FROM event_exports').get()).toEqual({ n: 0 })
      expect(db.prepare('SELECT COUNT(*) AS n FROM event_export_requests').get()).toEqual({ n: 0 })
    },
  )
})

/**
 * The same gap, for the source offer (roadmap G1-04 / P1-05).
 *
 * `env.test.ts` proves `SOURCE_CODE_URL` and `SOURCE_REF` parse and `aboutRoutes.test.ts`
 * proves the route prints what it is handed, but the harness there hands it a made-up
 * `{ version, sourceUrl }`. What only this boot can show is the composition root doing its
 * two jobs: reading the **one** version (`version.ts`, the same answer `/api/health` gives)
 * and resolving the link from the parsed configuration rather than from a constant.
 */
describe('createContainer: the source offer reaches /api/about', () => {
  const UPSTREAM = 'https://github.com/Irony42/EventSlide'

  it('names the running version and its upstream tag on a box that configures nothing', async () => {
    const { app } = await boot({})

    const response = await request(app).get('/api/about')

    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({
      version: appVersion(),
      sourceUrl: `${UPSTREAM}/tree/v${appVersion()}`,
    })
  })

  it('reports the same version as /api/health, so the two endpoints cannot name different builds', async () => {
    const { app } = await boot({})

    const [about, health] = await Promise.all([
      request(app).get('/api/about'),
      request(app).get('/api/health'),
    ])

    expect(about.body.version).toBe(health.body.version)
  })

  it("offers the operator's own SOURCE_CODE_URL when one is set", async () => {
    const { app } = await boot({ SOURCE_CODE_URL: 'https://git.example.org/me/eventslide' })

    const response = await request(app).get('/api/about')

    expect(response.body.sourceUrl).toBe('https://git.example.org/me/eventslide')
  })

  it('offers the ref the image was built from when the build argument was given', async () => {
    const { app } = await boot({ SOURCE_REF: 'v9.9.9' })

    const response = await request(app).get('/api/about')

    expect(response.body.sourceUrl).toBe(`${UPSTREAM}/tree/v9.9.9`)
  })

  it.each([
    ['off', false],
    ['on', true],
  ] as const)('states SITE_ADMIN=%s as the flag the SPA reads', async (mode, flag) => {
    const { app } = await boot({ SITE_ADMIN: mode })

    const response = await request(app).get('/api/about')

    // No relay on this box, so no self-service reset: the flag the sign-in page reads is off.
    expect(response.body.features).toEqual({
      siteAdmin: flag,
      forgotPassword: false,
      hostMail: false,
      guestMail: false,
      signup: 'off',
      customSlugs: true,
      slugSuffix: 'none',
    })
  })

  it('states ALLOW_CUSTOM_SLUGS and EVENT_SLUG_SUFFIX as the flags the creation form reads', async () => {
    // The hosted profile: the form must not offer a field the create use case refuses, so the flag
    // has to come from the same parsed value the use case is built from.
    const { app } = await boot({ ALLOW_CUSTOM_SLUGS: 'false', EVENT_SLUG_SUFFIX: 'random' })

    const response = await request(app).get('/api/about')

    expect(response.body.features).toMatchObject({ customSlugs: false, slugSuffix: 'random' })
  })
})

/**
 * `EVENT_CREATION` reaching `createEvent`, and the use case running over the real adapters
 * the container wires (P3-05 / G2-04).
 *
 * `env.test.ts` proves the variable parses and `createEvent.test.ts` proves what the use
 * case does with a policy, over fakes. What neither reaches is the line in `usecases.ts`
 * that hands one to the other, and the SQLite adapters standing behind the ports: a policy
 * wired as a constant, or a `users` or `clients` handed the wrong repository, passes both.
 * So the accounts here are rows, the client is a row, and the answers come from the real
 * `SqliteEventRepository.createWithOwner`.
 */
describe('createContainer: EVENT_CREATION reaches createEvent', () => {
  const insertUser = (container: Container, id: string, siteRole: 'none' | 'operator'): void => {
    container.db
      .prepare(
        `INSERT INTO users (id, email, password_hash, created_at, site_role)
         VALUES (?, ?, 'hash:x', ?, ?)`,
      )
      .run(id, `${id}@example.test`, new Date().toISOString(), siteRole)
  }

  const insertClientMember = (container: Container, userId: string): void => {
    const at = new Date().toISOString()
    container.db
      .prepare('INSERT INTO clients (id, name, created_at) VALUES (?, ?, ?)')
      .run('client-1', 'Atelier Camille', at)
    container.db
      .prepare(
        `INSERT INTO client_members (client_id, user_id, role, granted_at)
         VALUES ('client-1', ?, 'member', ?)`,
      )
      .run(userId, at)
  }

  const eventRow = (container: Container, slug: string) =>
    container.db
      .prepare<[string], { readonly client_id: string | null }>(
        'SELECT client_id FROM events WHERE slug = ?',
      )
      .get(slug)

  it('lets an account with no client create an event on a box that never set it', async () => {
    const container = await boot({})
    insertUser(container, 'user-invitee', 'none')

    const result = await container.usecases.createEvent({
      ownerId: asUserId('user-invitee'),
      name: 'Camille & Sacha',
    })

    expect(result.ok).toBe(true)
    expect(eventRow(container, 'camille-sacha')?.client_id).toBeNull()
  })

  it('refuses that same account once EVENT_CREATION=clientMembers is set', async () => {
    const container = await boot({ SITE_ADMIN: 'on', EVENT_CREATION: 'clientMembers' })
    insertUser(container, 'user-invitee', 'none')

    const result = await container.usecases.createEvent({
      ownerId: asUserId('user-invitee'),
      name: 'Camille & Sacha',
    })

    expect(!result.ok && result.error.code).toBe('event.creationNotAllowed')
    expect(eventRow(container, 'camille-sacha')).toBeUndefined()
  })

  it('still lets the operator create one, with no client', async () => {
    const container = await boot({ SITE_ADMIN: 'on', EVENT_CREATION: 'clientMembers' })
    insertUser(container, 'user-operator', 'operator')

    const result = await container.usecases.createEvent({
      ownerId: asUserId('user-operator'),
      name: 'Camille & Sacha',
    })

    expect(result.ok).toBe(true)
    expect(eventRow(container, 'camille-sacha')?.client_id).toBeNull()
  })

  it('stores the member’s client on the event and counts it, in the real database', async () => {
    const container = await boot({ SITE_ADMIN: 'on', EVENT_CREATION: 'clientMembers' })
    insertUser(container, 'user-member', 'none')
    insertClientMember(container, 'user-member')

    const result = await container.usecases.createEvent({
      ownerId: asUserId('user-member'),
      name: 'Camille & Sacha',
    })

    expect(result.ok).toBe(true)
    expect(eventRow(container, 'camille-sacha')?.client_id).toBe('client-1')
    expect(
      container.db
        .prepare<[], { readonly n: number }>(
          "SELECT events_created_in_period AS n FROM clients WHERE id = 'client-1'",
        )
        .get()?.n,
    ).toBe(1)
  })
})

describe('createContainer: the audit log is wired end to end (roadmap 10.8)', () => {
  const rows = (db: Container['db']): number =>
    (db.prepare(`SELECT COUNT(*) AS n FROM audit_log`).get() as { n: number }).n

  it('writes setClientCeilings’ entry into the real audit_log, not into a fake', async () => {
    const { usecases, db } = await boot({ SITE_ADMIN: 'on' })
    const created = await usecases.createClient({ name: 'Atelier Photo Camille' })
    if (!created.ok) throw new Error(`fixture rejected: ${created.error.code}`)

    const changed = await usecases.setClientCeilings({
      clientId: created.value.id,
      ceilings: { maxEvents: 3 },
      reason: 'Essai de câblage',
      actor: { kind: 'integration', label: 'test:wiring' },
    })

    expect(changed.ok).toBe(true)
    expect(db.prepare(`SELECT action, actor_kind, client_id FROM audit_log`).all()).toEqual([
      { action: 'client.ceilingsChanged', actor_kind: 'integration', client_id: created.value.id },
    ])
  })

  describe('NEW_CLIENT_* reaches provisionClientOwner (G2-18)', () => {
    const provision = (booted: Container) =>
      booted.usecases.provisionClientOwner({
        clientName: 'Camille et Sacha',
        ownerEmail: 'proprietaire@example.org',
        locale: 'fr',
        createdBy: null,
      })

    const clientRow = (db: Container['db']) =>
      db
        .prepare(
          `SELECT max_events, max_events_per_period, max_total_bytes, max_event_quota_bytes,
                  max_retention_days, max_live_days, clips_allowed, period_started_at
             FROM clients`,
        )
        .all()

    it('starts the client with the configured ceilings in the real clients table, and writes them to the real audit_log', async () => {
      const booted = await boot({
        SITE_ADMIN: 'on',
        NEW_CLIENT_MAX_EVENTS: '1',
        NEW_CLIENT_MAX_EVENTS_PER_PERIOD: '6',
        NEW_CLIENT_MAX_TOTAL_BYTES: '20000000000',
        NEW_CLIENT_MAX_EVENT_QUOTA_BYTES: '5000000000',
        NEW_CLIENT_MAX_RETENTION_DAYS: '30',
        NEW_CLIENT_MAX_LIVE_DAYS: '3',
        NEW_CLIENT_CLIPS_ALLOWED: 'false',
      })

      const provisioned = await provision(booted)

      expect(provisioned.ok).toBe(true)
      expect(clientRow(booted.db)).toEqual([
        {
          max_events: 1,
          max_events_per_period: 6,
          max_total_bytes: 20_000_000_000,
          max_event_quota_bytes: 5_000_000_000,
          max_retention_days: 30,
          max_live_days: 3,
          clips_allowed: 0,
          period_started_at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/),
        },
      ])
      const logged = booted.db
        .prepare('SELECT action, actor_kind, details FROM audit_log')
        .all() as {
        action: string
        actor_kind: string
        details: string
      }[]
      expect(logged.map((row) => [row.action, row.actor_kind])).toEqual([
        ['client.created', 'system'],
        // The invitation's own line (G2-14), written once it exists.
        ['invitation.issued', 'system'],
      ])
      expect(JSON.parse(logged[0]?.details ?? '{}')).toMatchObject({
        ceilings: { maxEvents: 1, maxLiveDays: 3, clipsAllowed: false },
      })
    })

    it('shows the same defaults to the operator, through the real session, gate and route', async () => {
      const OPERATOR = 'operateur@example.org'
      const PASSWORD = 'un-mot-de-passe-solide'
      const booted = await boot({
        SITE_ADMIN: 'on',
        BOOTSTRAP_OWNER_EMAIL: OPERATOR,
        BOOTSTRAP_OWNER_PASSWORD: PASSWORD,
        NEW_CLIENT_MAX_EVENTS: '2',
        NEW_CLIENT_MAX_LIVE_DAYS: '3',
        NEW_CLIENT_CLIPS_ALLOWED: 'false',
        NEW_CLIENT_BOOKS_ALLOWED: 'false',
      })
      // A bootstrapped owner must choose a new password before anything else; not what is under test.
      booted.db.prepare('UPDATE users SET must_change_password = 0').run()
      const agent = request.agent(booted.app)
      const first = await agent.get('/api/auth/me')
      const cookie = (first.headers['set-cookie'] as unknown as string[] | undefined)?.find((c) =>
        c.startsWith(`${CSRF_COOKIE}=`),
      )
      const csrf = decodeURIComponent(cookie?.slice(CSRF_COOKIE.length + 1).split(';')[0] ?? '')
      const login = await agent
        .post('/api/auth/login')
        .set(CSRF_HEADER, csrf)
        .send({ email: OPERATOR, password: PASSWORD })
      expect(login.status, JSON.stringify(login.body)).toBe(200)

      const response = await agent.get('/api/site/client-defaults')

      expect(response.status).toBe(200)
      expect(response.body).toEqual({
        ceilings: {
          maxEvents: 2,
          maxEventsPerPeriod: null,
          maxTotalBytes: null,
          maxEventQuotaBytes: null,
          maxRetentionDays: null,
          maxLiveDays: 3,
          clipsAllowed: false,
          booksAllowed: false,
          channelsAllowed: false,
        },
      })
    })

    it('starts the client with no ceiling on a box that set none, which is every self-hosted box', async () => {
      const booted = await boot({})

      await provision(booted)

      expect(clientRow(booted.db)).toEqual([
        {
          max_events: null,
          max_events_per_period: null,
          max_total_bytes: null,
          max_event_quota_bytes: null,
          max_retention_days: null,
          max_live_days: null,
          clips_allowed: 1,
          period_started_at: null,
        },
      ])
    })
  })

  it('hands AUDIT_RETENTION_DAYS to the pruning use case, so the cutoff is that many days back', async () => {
    const { usecases } = await boot({ AUDIT_RETENTION_DAYS: '400' })

    const report = await usecases.pruneAuditLog()

    const daysBack = (Date.now() - report.cutoff.getTime()) / 86_400_000
    expect(Math.round(daysBack)).toBe(400)
  })

  it('has the retention sweep prune an old entry through the real adapter, and leave the gate shut', async () => {
    const { retention, db } = await boot({ RETENTION_SWEEP_INTERVAL_MINUTES: '60' })
    await new SqliteAuditLog(db).record(
      anAuditEntry({
        at: new Date('2001-01-01T00:00:00.000Z'),
        actor: { kind: 'integration', label: 'test:wiring' },
      }),
    )
    expect(rows(db)).toBe(1)

    await retention?.runOnce()

    expect(rows(db)).toBe(0)
    expect(db.prepare(`SELECT open FROM audit_prune_gate`).get()).toEqual({ open: 0 })
  })
})

/**
 * The same gap, for the support links (roadmap G4-02): `env.test.ts` proves the two
 * variables parse and `aboutRoutes.test.ts` proves the route leaves an unset link out, but
 * only this boot shows the composition root handing the parsed value to the route — and,
 * above all, that a box which sets nothing says nothing about money.
 */
describe('createContainer: the support links reach /api/about', () => {
  it('publishes no link on a box that configures nothing', async () => {
    const { app } = await boot({})

    const response = await request(app).get('/api/about')

    expect(response.body.links).toEqual({})
  })

  it('publishes none when compose renders the unset variables as empty strings', async () => {
    // `DONATION_URL: ${DONATION_URL:-}` is what `docker compose up` sends by default.
    const { app } = await boot({ DONATION_URL: '', BUDGET_URL: '' })

    const response = await request(app).get('/api/about')

    expect(response.body.links).toEqual({})
  })

  it('publishes DONATION_URL as links.donate and BUDGET_URL as links.budget', async () => {
    const { app } = await boot({
      DONATION_URL: 'https://opencollective.com/eventslide',
      BUDGET_URL: 'https://opencollective.com/eventslide/budget',
    })

    const response = await request(app).get('/api/about')

    expect(response.body.links).toEqual({
      donate: 'https://opencollective.com/eventslide',
      budget: 'https://opencollective.com/eventslide/budget',
    })
  })

  it('does not tie one link to the other', async () => {
    const { app } = await boot({ BUDGET_URL: 'https://ledger.example.org/' })

    const response = await request(app).get('/api/about')

    expect(response.body.links).toEqual({ budget: 'https://ledger.example.org/' })
  })
})

/**
 * A client's ceilings reaching every write path, over the real adapters the container wires
 * (roadmap §10.5 / G2-05).
 *
 * The use-case tests prove each rule over fakes; what only the composition root can get wrong
 * is the plumbing — a use case handed no `clients`, the notice days read from the wrong field,
 * a repository answering `contextForEvent` for the wrong row. So the client, its event and the
 * ceilings are rows, and the answers come from `SqliteClientRepository` and
 * `SqliteEventRepository` themselves.
 */
describe('createContainer: a client’s ceilings reach every write path', () => {
  const DAY = 86_400_000
  const OWNER = asUserId('user-owner')

  const isoDaysAgo = (days: number): string => new Date(Date.now() - days * DAY).toISOString()

  const seedClientEvent = (
    container: Container,
    input: {
      readonly status: string
      readonly ceilings?: string
      readonly clientSets?: string
      readonly openedDaysAgo?: number
      readonly closedDaysAgo?: number
      readonly settings?: string
    },
  ): void => {
    const at = new Date().toISOString()
    container.db
      .prepare(
        `INSERT INTO users (id, email, password_hash, created_at) VALUES (?, 'owner@example.test', 'hash:x', ?)`,
      )
      .run(OWNER, at)
    container.db
      .prepare(`INSERT INTO clients (id, name, created_at) VALUES ('client-1', 'Atelier', ?)`)
      .run(at)
    if (input.ceilings !== undefined) {
      container.db.prepare(`UPDATE clients SET ${input.ceilings} WHERE id = 'client-1'`).run()
    }
    container.db
      .prepare(
        `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes,
                             created_at, client_id, opened_at, closed_at)
         VALUES ('event-1', ?, 'Soirée', 'soiree', 'H7K2QM', ?, ?, 1000000000, ?, 'client-1', ?, ?)`,
      )
      .run(
        OWNER,
        input.status,
        input.settings ?? JSON.stringify(anEventSettings().toProps()),
        at,
        input.openedDaysAgo === undefined ? null : isoDaysAgo(input.openedDaysAgo),
        input.closedDaysAgo === undefined ? null : isoDaysAgo(input.closedDaysAgo),
      )
    container.db
      .prepare(
        `INSERT INTO event_memberships (event_id, user_id, role, granted_at)
         VALUES ('event-1', ?, 'owner', ?)`,
      )
      .run(OWNER, at)
  }

  const rowOfEvent = (container: Container) =>
    container.db
      .prepare<[], { readonly status: string; readonly closed_at: string | null }>(
        `SELECT status, closed_at FROM events WHERE id = 'event-1'`,
      )
      .get()

  it('refuses opening an event for a client with live_allowed = 0, as 403 client.liveNotAllowed', async () => {
    const container = await boot({})
    seedClientEvent(container, { status: 'draft', ceilings: 'live_allowed = 0' })

    const result = await container.usecases.changeEventStatus({
      eventId: asEventId('event-1'),
      actorId: OWNER,
      status: 'live',
    })

    expect(!result.ok && result.error.code).toBe('client.liveNotAllowed')
    expect(rowOfEvent(container)?.status).toBe('draft')
  })

  it('refuses a reopening after the live window, as 403 client.liveWindowOver', async () => {
    const container = await boot({})
    seedClientEvent(container, {
      status: 'closed',
      ceilings: 'max_live_days = 3',
      openedDaysAgo: 10,
      closedDaysAgo: 9,
    })

    const result = await container.usecases.changeEventStatus({
      eventId: asEventId('event-1'),
      actorId: OWNER,
      status: 'live',
    })

    expect(!result.ok && result.error.code).toBe('client.liveWindowOver')
  })

  it('refuses a retention above max_retention_days, as 400 client.retentionAboveCeiling', async () => {
    const container = await boot({})
    seedClientEvent(container, { status: 'draft', ceilings: 'max_retention_days = 30' })

    const result = await container.usecases.updateEventSettings({
      eventId: asEventId('event-1'),
      actorId: OWNER,
      patch: { retentionDays: 90 },
    })

    expect(!result.ok && result.error.code).toBe('client.retentionAboveCeiling')
  })

  it('closes a live event whose client’s window has run out, on the schedule sweep', async () => {
    const container = await boot({})
    seedClientEvent(container, {
      status: 'live',
      ceilings: 'max_live_days = 3',
      openedDaysAgo: 4,
    })

    const report = await container.usecases.applyEventSchedules()

    expect(report.autoClosed).toEqual(['event-1'])
    expect(rowOfEvent(container)?.status).toBe('closed')
    expect(rowOfEvent(container)?.closed_at).not.toBeNull()
  })

  describe('RETENTION_CAP_NOTICE_DAYS reaches the purge', () => {
    /** Closed 60 days ago, kept for ever, under a ceiling lowered 11 days ago to 14. */
    const lowered = (container: Container): void =>
      seedClientEvent(container, {
        status: 'closed',
        ceilings: `max_retention_days = 14, retention_cap_since = '${isoDaysAgo(11)}'`,
        openedDaysAgo: 61,
        closedDaysAgo: 60,
        settings: JSON.stringify(anEventSettings({ retentionDays: null }).toProps()),
      })

    it('spares it for the default thirty days after the ceiling was lowered', async () => {
      const container = await boot({})
      lowered(container)

      const report = await container.usecases.purgeExpiredEvents()

      expect(report.purged).toEqual([])
    })

    it('purges it once the configured, shorter notice has run', async () => {
      const container = await boot({ RETENTION_CAP_NOTICE_DAYS: '10' })
      lowered(container)

      const report = await container.usecases.purgeExpiredEvents()

      expect(report.purged).toEqual(['event-1'])
    })
  })
})

/**
 * `PUBLIC_URL` is spelled once by `loadConfig` and read in four places that each build a
 * link from it: the QR on the projected wall (and, through the same presenter context, the
 * host's event page and the shared gallery), the invitation and the password-reset mails.
 * `env.test.ts` proves what `loadConfig` returns, but the ring-4 harness builds its own
 * presenter context and never calls it, so nothing there can say whether the canonical value
 * is the one that reaches a response. These boot the real container and read what a guest's
 * phone and an invitee's mailbox are actually given.
 *
 * The reverse-proxied sub-path is in the value on purpose: a canonical form that lower-cased
 * or dropped it would send every QR code of such a deployment somewhere else.
 */
describe('createContainer: PUBLIC_URL reaches the links in its canonical form', () => {
  const TYPED = 'HTTPS://Photos.Example.com:443/EventSlide/'
  const CANONICAL = 'https://photos.example.com/EventSlide'

  const relays: SmtpSink[] = []
  afterEach(async () => {
    await Promise.all(relays.splice(0).map((relay) => relay.close()))
  })

  it('builds the wall’s join link, the QR a guest scans, from the canonical origin and the prefix', async () => {
    const booted = await boot({ PUBLIC_URL: TYPED })
    booted.db
      .prepare(
        `INSERT INTO users (id, email, password_hash, created_at, site_role)
         VALUES ('user-host', 'user-host@example.test', 'hash:x', ?, 'none')`,
      )
      .run(new Date().toISOString())
    const created = await booted.usecases.createEvent({
      ownerId: asUserId('user-host'),
      name: 'Camille & Sacha',
    })
    if (!created.ok) throw new Error(`fixture rejected: ${created.error.code}`)
    const opened = await booted.usecases.changeEventStatus({
      eventId: created.value.id,
      actorId: asUserId('user-host'),
      status: 'live',
    })
    if (!opened.ok) throw new Error(`fixture rejected: ${opened.error.code}`)
    const row = booted.db
      .prepare<[], { readonly join_code: string }>('SELECT join_code FROM events')
      .get()
    if (row === undefined) throw new Error('fixture: no event row')

    const wall = await request(booted.app).get(`/api/events/${created.value.slug}/wall`)

    expect(wall.status).toBe(200)
    expect(wall.body.joinUrl).toBe(`${CANONICAL}/join/${row.join_code}`)
  })

  it('builds the invitation link, the one a host passes on when the box has no relay, the same way', async () => {
    const booted = await boot({ PUBLIC_URL: TYPED })

    const provisioned = await booted.usecases.provisionClientOwner({
      clientName: 'Camille et Sacha',
      ownerEmail: 'camille@example.org',
      locale: 'fr',
      createdBy: null,
    })

    const invitation = provisioned.ok ? provisioned.value.invitation : null
    const link = invitation !== null && 'link' in invitation ? invitation.link : ''
    expect(link).toMatch(/^https:\/\/photos\.example\.com\/EventSlide\/invite\/[A-Za-z0-9_-]{43}$/)
  })

  it('builds the link of a password-reset mail the same way, as the relay received it', async () => {
    const relay = await startSmtpSink()
    relays.push(relay)
    const booted = await boot({
      SMTP_URL: `smtp://127.0.0.1:${relay.port}`,
      MAIL_FROM: 'no-reply@photos.example.org',
      PUBLIC_URL: TYPED,
      BOOTSTRAP_OWNER_EMAIL: 'hote@example.org',
      BOOTSTRAP_OWNER_PASSWORD: 'un-mot-de-passe-solide',
    })

    const requested = await booted.usecases.requestPasswordReset({
      email: 'hote@example.org',
      locale: 'en',
    })
    if (!requested.ok) throw new Error(`fixture rejected: ${requested.error.code}`)
    await requested.value.completion
    await vi.waitFor(() => expect(relay.messages).toHaveLength(1))

    const text = parseMessage(relay.messages[0]?.raw ?? '').text ?? ''
    expect(text).toContain(`${CANONICAL}/password/reset/`)
    expect(text).not.toContain('Photos.Example.com')
  })
})

/**
 * Outgoing mail (G2-07 / P3-08): the composition root choosing the mailer.
 *
 * `env.test.ts` proves `SMTP_URL` parses and `smtpMailer.test.ts` proves the adapter speaks
 * SMTP, but neither can show **which one the box gets**, and a wrong answer in either
 * direction is quiet: `NullMailer` wired where a relay is configured means invitations are
 * never e-mailed and nothing says so; the SMTP adapter wired where none is configured means
 * every send is a connection attempt to nowhere. Both go through one conditional in
 * `container.ts`, and this is the only test that boots through it.
 */
describe('createContainer: outgoing mail', () => {
  const recipientOf = (address: string): EmailAddress => {
    const parsed = EmailAddress.create(address)
    if (!parsed.ok) throw new Error(`invalid fixture: ${parsed.error.code}`)
    return parsed.value
  }
  const aMail = (): OutgoingMail => ({
    to: recipientOf('camille@example.org'),
    subject: 'Your invitation',
    text: 'Open the link to choose a password.',
  })

  const relays: SmtpSink[] = []
  afterEach(async () => {
    await Promise.all(relays.splice(0).map((relay) => relay.close()))
  })

  it('wires the NullMailer on a box that never set SMTP_URL, which is the self-hoster default', async () => {
    const { mailer } = await boot({})

    expect(mailer.canDeliver).toBe(false)
    const result = await mailer.send(aMail())
    expect(!result.ok && result.error.code).toBe('mail.notConfigured')
  })

  it('wires the NullMailer when both variables are blank, which is what compose sends with neither set', async () => {
    const { mailer } = await boot({ SMTP_URL: '', MAIL_FROM: '' })

    expect(mailer.canDeliver).toBe(false)
  })

  it('wires the SMTP adapter when SMTP_URL is set, and a message really reaches the relay', async () => {
    const relay = await startSmtpSink({ auth: { user: 'camille', pass: 'p@ss' } })
    relays.push(relay)
    const { mailer } = await boot({
      SMTP_URL: `smtp://camille:p%40ss@127.0.0.1:${relay.port}`,
      MAIL_FROM: 'EventSlide <no-reply@photos.example.org>',
    })

    expect(mailer.canDeliver).toBe(true)
    const result = await mailer.send(aMail())

    expect(result.ok).toBe(true)
    expect(relay.messages).toHaveLength(1)
    // The configured sender and login both came through the container, not a default.
    expect(relay.messages[0]?.envelopeFrom).toBe('no-reply@photos.example.org')
    expect(relay.messages[0]?.envelopeTo).toEqual(['camille@example.org'])
    expect(parseMessage(relay.messages[0]?.raw ?? '').subject).toBe('Your invitation')
    expect(relay.logins).toEqual([{ user: 'camille', pass: 'p@ss' }])
  })

  it('opens no connection at boot: the relay is dialled by the first send and by nothing before it', async () => {
    // Counted at the relay rather than inferred from a login, because a relay that wants
    // none would never notice a connection made for a `verify()` at start-up — and a boot
    // that waits on a mail server is a photo wall that does not start when the server is slow.
    const relay = await startSmtpSink()
    relays.push(relay)
    const { mailer } = await boot({
      SMTP_URL: `smtp://127.0.0.1:${relay.port}`,
      MAIL_FROM: 'no-reply@photos.example.org',
    })

    expect(relay.connections).toBe(0)

    await mailer.send(aMail())

    expect(relay.connections).toBe(1)
  })

  it('boots when the relay is down, because a photo wall must serve a room whatever the mail server is doing', async () => {
    const relay = await startSmtpSink()
    const { port } = relay
    await relay.close()

    const { mailer } = await boot({
      SMTP_URL: `smtp://127.0.0.1:${port}`,
      MAIL_FROM: 'no-reply@photos.example.org',
    })

    // Chosen at boot, discovered on the first send — as a failure, never as a throw.
    expect(mailer.canDeliver).toBe(true)
    const result = await mailer.send(aMail())
    expect(!result.ok && result.error.code).toBe('mail.transient')
  })

  /**
   * What the container logs when it wires a relay: where it will connect, never how it
   * authenticates. Captured below the logger, where pino's output leaves the process, so it
   * is the bytes an operator's log shipper would collect and not the arguments of a call.
   */
  it('logs the relay by host and port at boot, and never its URL or its password', async () => {
    const PASSWORD = 'PASSWORD-CANARY-9e41'
    // Production, because that is the posture that writes JSON to fd 1; development would hand
    // the line to `pino-pretty` in a worker thread, below this capture.
    const output = await captureDescriptorOutputWhile(async () => {
      await boot({
        NODE_ENV: 'production',
        LOG_LEVEL: 'info',
        PUBLIC_URL: 'https://photos.example.com',
        SESSION_SECRET: 'f3b1c9d7e5a2408c9b6d1e4f7a0c3b5d8e2f6a19c4d7b0e3',
        GUEST_TOKEN_SECRET: '9a7c5e3b1d8f6042ae1c3b5d7f9014682a4c6e8b0d2f4a6c',
        TRUST_PROXY_HOPS: '1',
        SMTP_URL: `smtps://camille:${PASSWORD}@mail.example.com:2465`,
        MAIL_FROM: 'no-reply@photos.example.org',
      })
    })

    expect(output).toContain('outgoing mail goes through an SMTP relay')
    expect(output).toContain('mail.example.com')
    expect(output).toContain('2465')
    expect(output).not.toContain(PASSWORD)
    expect(output).not.toContain('camille')
  })
})

/**
 * The same gap, for the operator's identity (roadmap G2-17 / P3-18): `env.test.ts` proves the
 * seven variables parse, `aboutRoutes.test.ts` proves the route leaves an unset one out, and
 * `getPrivacyNotice.test.ts` proves a use case names the operator it was given. Only this boot
 * shows the composition root handing the parsed values to **both** the route and the three use
 * cases — and that a box which sets none of them says nothing, to anyone.
 */
describe('createContainer: the operator reaches /api/about and the guest notice', () => {
  /**
   * What the notice handed to a guest who joins a freshly created event says about its
   * operator, through the real use cases over the real SQLite file: the owner is a row, the
   * event is created by `createEvent`, and the join is `joinEvent` with the code it minted.
   */
  const joinFreshEvent = async (booted: Container) => {
    booted.db
      .prepare(
        `INSERT INTO users (id, email, password_hash, created_at, site_role)
         VALUES ('user-host', 'user-host@example.test', 'hash:x', ?, 'none')`,
      )
      .run(new Date().toISOString())
    const created = await booted.usecases.createEvent({
      ownerId: asUserId('user-host'),
      name: 'Camille & Sacha',
    })
    if (!created.ok) throw new Error(`fixture rejected: ${created.error.code}`)
    // A new event is a draft, and the front door answers only for one that is live.
    const opened = await booted.usecases.changeEventStatus({
      eventId: created.value.id,
      actorId: asUserId('user-host'),
      status: 'live',
    })
    if (!opened.ok) throw new Error(`fixture rejected: ${opened.error.code}`)
    const row = booted.db
      .prepare<[], { readonly join_code: string }>('SELECT join_code FROM events')
      .get()
    if (row === undefined) throw new Error('fixture: no event row')

    const joined = await booted.usecases.joinEvent({ joinCode: row.join_code })
    if (!joined.ok) throw new Error(`fixture rejected: ${joined.error.code}`)
    return { eventId: created.value.id, ...joined.value }
  }

  const noticeOperatorOn = async (booted: Container): Promise<string | null> =>
    (await joinFreshEvent(booted)).privacyNotice.notice.operator

  it('publishes no operator and no legal link on a box that configures nothing', async () => {
    const { app } = await boot({})

    const response = await request(app).get('/api/about')

    expect(response.body.operator).toBeUndefined()
    expect(response.body.links).toEqual({})
  })

  it('publishes none when compose renders the unset variables as empty strings', async () => {
    const { app } = await boot({
      OPERATOR_NAME: '',
      OPERATOR_CONTACT_EMAIL: '',
      LEGAL_TERMS_URL: '',
      LEGAL_PRIVACY_URL: '',
      LEGAL_NOTICE_URL: '',
      SUPPORT_URL: '',
      REPORT_URL: '',
    })

    const response = await request(app).get('/api/about')

    expect(response.body.operator).toBeUndefined()
    expect(response.body.links).toEqual({})
  })

  it('publishes the operator, and each link under the name the plan gives it', async () => {
    const { app } = await boot({
      OPERATOR_NAME: 'Association Les Photographes',
      OPERATOR_CONTACT_EMAIL: 'contact@hosted.example.org',
      LEGAL_TERMS_URL: 'https://hosted.example.org/legal/cgu',
      LEGAL_PRIVACY_URL: 'https://hosted.example.org/legal/confidentialite',
      LEGAL_NOTICE_URL: '/legal/mentions',
      SUPPORT_URL: '/legal/avant-evenement',
      REPORT_URL: '/legal/signaler',
    })

    const response = await request(app).get('/api/about')

    expect(response.body.operator).toEqual({
      name: 'Association Les Photographes',
      contactEmail: 'contact@hosted.example.org',
    })
    expect(response.body.links).toEqual({
      terms: 'https://hosted.example.org/legal/cgu',
      privacy: 'https://hosted.example.org/legal/confidentialite',
      legalNotice: '/legal/mentions',
      support: '/legal/avant-evenement',
      report: '/legal/signaler',
    })
  })

  it('publishes a name with no contact address', async () => {
    const { app } = await boot({ OPERATOR_NAME: 'Les Photographes' })

    const response = await request(app).get('/api/about')

    expect(response.body.operator).toEqual({ name: 'Les Photographes' })
  })

  it('publishes a link on a box that named nobody, with no operator beside it', async () => {
    const { app } = await boot({ REPORT_URL: '/legal/signaler' })

    const response = await request(app).get('/api/about')

    expect(response.body.operator).toBeUndefined()
    expect(response.body.links).toEqual({ report: '/legal/signaler' })
  })

  it('names the operator in the notice a joining guest is handed', async () => {
    const booted = await boot({ OPERATOR_NAME: 'Association Les Photographes' })

    expect(await noticeOperatorOn(booted)).toBe('Association Les Photographes')
  })

  it('lets that guest acknowledge the notice and read it back as current, which needs all three use cases to name the same operator', async () => {
    // `joinEvent`, `getPrivacyNotice` and `acknowledgePrivacyNotice` each derive the notice.
    // Handed the name in one place and not another, a guest would be shown a revision that
    // the acknowledgement refuses as outdated, and asked again for ever.
    const booted = await boot({ OPERATOR_NAME: 'Association Les Photographes' })
    const joined = await joinFreshEvent(booted)
    const { eventId, guestId, privacyNotice } = joined

    const acknowledged = await booted.usecases.acknowledgePrivacyNotice({
      eventId,
      guestId,
      revision: privacyNotice.notice.revision,
    })
    const read = await booted.usecases.getPrivacyNotice({ eventId, guestId })

    expect(acknowledged.ok && acknowledged.value.acknowledgement).toBe('current')
    expect(read.ok && read.value.acknowledgement).toBe('current')
    expect(read.ok && read.value.notice.revision).toBe(privacyNotice.notice.revision)
  })

  it('names nobody in that notice on a box whose operator said nothing', async () => {
    const booted = await boot({})

    expect(await noticeOperatorOn(booted)).toBeNull()
  })
})

/**
 * A forgotten password, end to end through the real composition root (roadmap §10.3; free
 * plan G2-08, paid plan P3-09): the SMTP adapter against a relay in this process, the SQLite
 * adapters for accounts and tokens, the real hasher and the real session store.
 *
 * Every ring below this one proves a piece against a fake. What only this can show is that
 * the pieces are the ones the box wires: that `features.forgotPassword` is the mailer's own
 * `canDeliver`, that the link in a mail the relay actually received opens exactly one reset,
 * that the reset ends a session opened before it, and that no table of the database holds
 * the token it was sent.
 */
describe('createContainer: a forgotten password', () => {
  beforeEach(freezeTheClock)
  afterEach(() => {
    vi.useRealTimers()
  })
  const OWNER = 'hote@example.org'
  const OLD_PASSWORD = 'un-mot-de-passe-solide'
  const NEW_PASSWORD = 'une-phrase-de-passe-neuve'

  const relays: SmtpSink[] = []
  afterEach(async () => {
    await Promise.all(relays.splice(0).map((relay) => relay.close()))
  })

  const bootWithRelay = async (
    extra: Record<string, string> = {},
  ): Promise<{
    app: Container['app']
    relay: SmtpSink
    db: Container['db']
  }> => {
    const relay = await startSmtpSink()
    relays.push(relay)
    const booted = await boot({
      SMTP_URL: `smtp://127.0.0.1:${relay.port}`,
      MAIL_FROM: 'no-reply@photos.example.org',
      PUBLIC_URL: 'https://photos.example.org',
      BOOTSTRAP_OWNER_EMAIL: OWNER,
      BOOTSTRAP_OWNER_PASSWORD: OLD_PASSWORD,
      ...extra,
    })
    return { app: booted.app, relay, db: booted.db }
  }

  /** A browser that has loaded a page: it holds the CSRF cookie and echoes it. */
  const browser = async (app: Container['app']) => {
    const agent = request.agent(app)
    const first = await agent.get('/api/auth/me')
    const cookie = (first.headers['set-cookie'] as unknown as string[] | undefined)?.find((c) =>
      c.startsWith(`${CSRF_COOKIE}=`),
    )
    const token = cookie?.slice(CSRF_COOKIE.length + 1).split(';')[0] ?? ''
    return { agent, csrf: token }
  }

  const login = async (app: Container['app'], password: string) => {
    const { agent, csrf } = await browser(app)
    const response = await agent
      .post('/api/auth/login')
      .set(CSRF_HEADER, csrf)
      .send({ email: OWNER, password })
    return { agent, response }
  }

  const tokenIn = (relay: SmtpSink): string => {
    const text = parseMessage(relay.messages.at(-1)?.raw ?? '').text ?? ''
    const token = /\/password\/reset\/([A-Za-z0-9_-]+)/.exec(text)?.[1]
    if (token === undefined) throw new Error('the relay received no reset link')
    return token
  }

  it('states forgotPassword=true exactly when the box has a relay', async () => {
    const withRelay = await bootWithRelay()
    const answered = await request(withRelay.app).get('/api/about')
    expect(answered.body.features.forgotPassword).toBe(true)
  })

  it('states hostMail=true when the box has a relay, and false once HOST_MAIL_NOTICES is off (spec 32)', async () => {
    const withRelay = await bootWithRelay()
    expect((await request(withRelay.app).get('/api/about')).body.features.hostMail).toBe(true)

    const switchedOff = await bootWithRelay({ HOST_MAIL_NOTICES: 'off' })
    expect((await request(switchedOff.app).get('/api/about')).body.features.hostMail).toBe(false)
  })

  it('states guestMail=true only with a relay and GUEST_MAILS=on, off by default (spec 45)', async () => {
    const byDefault = await bootWithRelay()
    expect((await request(byDefault.app).get('/api/about')).body.features.guestMail).toBe(false)

    const on = await bootWithRelay({ GUEST_MAILS: 'on' })
    expect((await request(on.app).get('/api/about')).body.features.guestMail).toBe(true)

    const noRelay = await boot({ GUEST_MAILS: 'on' } as never)
    expect((await request(noRelay.app).get('/api/about')).body.features.guestMail).toBe(false)
  })

  it('answers 404 feature.unavailable, and issues nothing, on a box with no relay', async () => {
    const booted = await boot({
      BOOTSTRAP_OWNER_EMAIL: OWNER,
      BOOTSTRAP_OWNER_PASSWORD: OLD_PASSWORD,
    })
    const { agent, csrf } = await browser(booted.app)

    const response = await agent
      .post('/api/auth/password-reset/request')
      .set(CSRF_HEADER, csrf)
      .send({ email: OWNER })

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('feature.unavailable')
    const rows = booted.db.prepare('SELECT COUNT(*) AS n FROM account_tokens').get() as {
      n: number
    }
    expect(rows.n).toBe(0)
  })

  it('mails a link the relay receives, and that link resets the password exactly once', async () => {
    const { app, relay } = await bootWithRelay()
    const { agent, csrf } = await browser(app)

    const asked = await agent
      .post('/api/auth/password-reset/request')
      .set(CSRF_HEADER, csrf)
      .send({ email: OWNER, locale: 'en' })
    expect(asked.status).toBe(202)
    await vi.waitFor(() => expect(relay.messages).toHaveLength(1))
    const mail = parseMessage(relay.messages[0]?.raw ?? '')
    expect(mail.subject).toBe('Reset your EventSlide password')
    expect(relay.messages[0]?.envelopeTo).toEqual([OWNER])
    const token = tokenIn(relay)

    const spent = await agent
      .post('/api/auth/password-reset/confirm')
      .set(CSRF_HEADER, csrf)
      .send({ token, password: NEW_PASSWORD })
    const again = await agent
      .post('/api/auth/password-reset/confirm')
      .set(CSRF_HEADER, csrf)
      .send({ token, password: 'une-autre-phrase-de-passe' })

    expect(spent.status).toBe(204)
    expect(again.status).toBe(400)
    expect(again.body.error.code).toBe('auth.invalidToken')
    expect((await login(app, NEW_PASSWORD)).response.status).toBe(200)
    expect((await login(app, OLD_PASSWORD)).response.status).toBe(401)
  })

  it('ends a session that was open before the reset, on the real session store', async () => {
    const { app, relay } = await bootWithRelay()
    const elsewhere = await login(app, OLD_PASSWORD)
    expect(elsewhere.response.status).toBe(200)
    expect((await elsewhere.agent.get('/api/auth/me')).body.authenticated).toBe(true)
    const { agent, csrf } = await browser(app)
    await agent
      .post('/api/auth/password-reset/request')
      .set(CSRF_HEADER, csrf)
      .send({ email: OWNER })
    await vi.waitFor(() => expect(relay.messages).toHaveLength(1))
    await aMomentLater()

    await agent
      .post('/api/auth/password-reset/confirm')
      .set(CSRF_HEADER, csrf)
      .send({ token: tokenIn(relay), password: NEW_PASSWORD })
      .expect(204)

    expect((await elsewhere.agent.get('/api/auth/me')).body.authenticated).toBe(false)
  })

  it('keeps a session opened after the reset', async () => {
    const { app, relay } = await bootWithRelay()
    const { agent, csrf } = await browser(app)
    await agent
      .post('/api/auth/password-reset/request')
      .set(CSRF_HEADER, csrf)
      .send({ email: OWNER })
    await vi.waitFor(() => expect(relay.messages).toHaveLength(1))
    await agent
      .post('/api/auth/password-reset/confirm')
      .set(CSRF_HEADER, csrf)
      .send({ token: tokenIn(relay), password: NEW_PASSWORD })
      .expect(204)
    await aMomentLater()

    const fresh = await login(app, NEW_PASSWORD)

    expect((await fresh.agent.get('/api/auth/me')).body.authenticated).toBe(true)
  })

  it('writes the token nowhere in the database: only its digest is stored', async () => {
    const { app, relay, db } = await bootWithRelay()
    const { agent, csrf } = await browser(app)
    await agent
      .post('/api/auth/password-reset/request')
      .set(CSRF_HEADER, csrf)
      .send({ email: OWNER })
    await vi.waitFor(() => expect(relay.messages).toHaveLength(1))
    const token = tokenIn(relay)
    await agent
      .post('/api/auth/password-reset/confirm')
      .set(CSRF_HEADER, csrf)
      .send({ token, password: NEW_PASSWORD })
      .expect(204)

    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as {
      name: string
    }[]
    for (const { name } of tables) {
      const dump = JSON.stringify(db.prepare(`SELECT * FROM "${name}"`).all())
      expect(dump, `table ${name}`).not.toContain(token)
      expect(dump, `table ${name}`).not.toContain(NEW_PASSWORD)
    }
  })
})

/**
 * The credentials epoch through the real stack (roadmap §10.3; free plan G2-08, paid plan
 * P3-09): the SQLite session store, the SQLite user repository and the real hasher.
 *
 * `sessions` has no `user_id`, so "sign out everywhere" is only true if three things the
 * fakes can each pretend are really so together: the account row carries the epoch, the
 * session carries the instant it was issued, and the store really replaces a session when
 * the route regenerates it. This is the one test that boots all of it.
 */
describe('createContainer: sign out everywhere', () => {
  beforeEach(freezeTheClock)
  afterEach(() => {
    vi.useRealTimers()
  })
  const OWNER = 'hote@example.org'
  const PASSWORD = 'un-mot-de-passe-solide'
  const NEW_PASSWORD = 'une-phrase-de-passe-neuve'

  const bootOwner = async () => {
    const booted = await boot({
      BOOTSTRAP_OWNER_EMAIL: OWNER,
      BOOTSTRAP_OWNER_PASSWORD: PASSWORD,
    })
    // The first owner is created with a password they must change before anything else
    // (P3-03), and every route but three refuses them until they do. Which of those rules
    // holds is not this describe's subject, so the flag is cleared where a person would have
    // cleared it.
    booted.db.prepare('UPDATE users SET must_change_password = 0').run()
    return booted
  }

  /** A browser: it holds the CSRF cookie and the session cookie, and echoes the former. */
  const device = async (app: Container['app']) => {
    const agent = request.agent(app)
    const first = await agent.get('/api/auth/me')
    const cookie = (first.headers['set-cookie'] as unknown as string[] | undefined)?.find((c) =>
      c.startsWith(`${CSRF_COOKIE}=`),
    )
    const csrf = cookie?.slice(CSRF_COOKIE.length + 1).split(';')[0] ?? ''
    const login = await agent
      .post('/api/auth/login')
      .set(CSRF_HEADER, csrf)
      .send({ email: OWNER, password: PASSWORD })
    expect(login.status).toBe(200)
    const rotated = (login.headers['set-cookie'] as unknown as string[] | undefined)?.find((c) =>
      c.startsWith(`${CSRF_COOKIE}=`),
    )
    return { agent, csrf: rotated?.slice(CSRF_COOKIE.length + 1).split(';')[0] ?? csrf }
  }

  const isSignedIn = async (agent: ReturnType<typeof request.agent>): Promise<boolean> =>
    (await agent.get('/api/auth/me')).body.authenticated === true

  it('signs the other device out and keeps this one', async () => {
    const { app } = await bootOwner()
    const phone = await device(app)
    const laptop = await device(app)
    await aMomentLater()

    await laptop.agent
      .post('/api/auth/sessions/revoke-others')
      .set(CSRF_HEADER, laptop.csrf)
      .expect(204)

    expect(await isSignedIn(phone.agent)).toBe(false)
    expect(await isSignedIn(laptop.agent)).toBe(true)
  })

  it('signs the other device out when a password is changed, and keeps the one that changed it', async () => {
    const { app } = await bootOwner()
    const phone = await device(app)
    const laptop = await device(app)
    await aMomentLater()

    await laptop.agent
      .post('/api/auth/password')
      .set(CSRF_HEADER, laptop.csrf)
      .send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD })
      .expect(204)

    expect(await isSignedIn(phone.agent)).toBe(false)
    expect(await isSignedIn(laptop.agent)).toBe(true)
  })

  it('lets the same device sign in again after being signed out', async () => {
    const { app } = await bootOwner()
    const phone = await device(app)
    const laptop = await device(app)
    await aMomentLater()
    await laptop.agent
      .post('/api/auth/sessions/revoke-others')
      .set(CSRF_HEADER, laptop.csrf)
      .expect(204)
    await aMomentLater()

    const again = await phone.agent
      .post('/api/auth/login')
      .set(CSRF_HEADER, phone.csrf)
      .send({ email: OWNER, password: PASSWORD })

    expect(again.status).toBe(200)
    expect(await isSignedIn(phone.agent)).toBe(true)
  })

  it('stores the epoch on the account row, once, and no session row carries a user id', async () => {
    const booted = await bootOwner()
    const laptop = await device(booted.app)
    await aMomentLater()
    await laptop.agent
      .post('/api/auth/sessions/revoke-others')
      .set(CSRF_HEADER, laptop.csrf)
      .expect(204)

    const account = booted.db
      .prepare('SELECT credentials_changed_at FROM users WHERE email = ?')
      .get(OWNER) as { credentials_changed_at: string | null }
    const sessionColumns = (
      booted.db.prepare('PRAGMA table_info(sessions)').all() as { name: string }[]
    ).map((column) => column.name)

    expect(account.credentials_changed_at).toMatch(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/)
    expect(sessionColumns).not.toContain('user_id')
  })
})

/**
 * The operator's second factor through the real stack (roadmap §10.1; free plan G2-13, paid plan
 * P3-15): the SQLite repositories and session store, the real bcrypt hasher, the real AES-256-GCM
 * vault and the real HMAC engine, on a box configured the way the hosted instance is.
 *
 * The fakes can each pretend the parts agree: that the vault's text is what the table's `CHECK`
 * accepts, that the repository's conditional `UPDATE` really spends a step, that a session from the
 * SQLite store really carries the stamp the gate reads. This is the one place all of that is
 * asked of the real thing together.
 *
 * It uses the real clock, so it cannot wait thirty seconds between uses of a code. It does not
 * need to: the window accepts the step either side of now, and a code is only refused for a step
 * not later than the last one spent, so it spends different steps in a row.
 */
describe('createContainer: the operator’s second factor', () => {
  const OWNER = 'operateur@example.org'
  const PASSWORD = 'un-mot-de-passe-solide'
  const KEY = Buffer.alloc(32, 11)

  const hostedBox = (extra: Record<string, string> = {}): Record<string, string> => ({
    SITE_ADMIN: 'on',
    REQUIRE_OPERATOR_2FA: 'true',
    MFA_ENCRYPTION_KEY: KEY.toString('base64'),
    BOOTSTRAP_OWNER_EMAIL: OWNER,
    BOOTSTRAP_OWNER_PASSWORD: PASSWORD,
    ...extra,
  })

  /**
   * A bootstrapped owner is created with a provisional password, and the server refuses everything
   * but choosing a new one until it is. That is not what is under test here, so the flag is
   * cleared the way a person clearing it would have left the row.
   */
  const bootHosted = async (extra: Record<string, string> = {}): Promise<Container> => {
    const booted = await boot(hostedBox(extra))
    booted.db.prepare('UPDATE users SET must_change_password = 0').run()
    return booted
  }

  const browser = async (app: Container['app']) => {
    const agent = request.agent(app)
    const first = await agent.get('/api/auth/me')
    const cookie = (first.headers['set-cookie'] as unknown as string[] | undefined)?.find((c) =>
      c.startsWith(`${CSRF_COOKIE}=`),
    )
    let csrf = decodeURIComponent(cookie?.slice(CSRF_COOKIE.length + 1).split(';')[0] ?? '')
    const post = async (path: string, body: object = {}) => {
      const response = await agent.post(path).set(CSRF_HEADER, csrf).send(body)
      const rotated = (response.headers['set-cookie'] as unknown as string[] | undefined)?.find(
        (c) => c.startsWith(`${CSRF_COOKIE}=`),
      )
      if (rotated !== undefined) {
        csrf = decodeURIComponent(rotated.slice(CSRF_COOKIE.length + 1).split(';')[0] ?? '')
      }
      return response
    }
    return {
      agent,
      post,
      signIn: () => post('/api/auth/login', { email: OWNER, password: PASSWORD }),
    }
  }

  /** The code the app would show `offset` steps from now, from the real clock. */
  const codeFor = (secret: Uint8Array, offset: number): string =>
    nodeTotpEngine.codeAt(secret, totpStepAt(new Date()) + offset)

  const enrol = async (app: Container['app']) => {
    const operator = await browser(app)
    await operator.signIn()
    const started = await operator.post('/api/auth/2fa/enroll', { password: PASSWORD })
    expect(started.status, JSON.stringify(started.body)).toBe(200)
    const secret = decodeBase32(started.body.secret as string) ?? new Uint8Array()
    const confirmed = await operator.post('/api/auth/2fa/confirm', { code: codeFor(secret, 0) })
    return { operator, secret, started, recoveryCodes: confirmed.body.recoveryCodes as string[] }
  }

  it('closes /api/site to a session that has not passed it, and opens it to one that has', async () => {
    const { app } = await bootHosted()
    const operator = await browser(app)
    await operator.signIn()
    const before = await operator.agent.get(NEVER_A_SITE_ROUTE)

    const started = await operator.post('/api/auth/2fa/enroll', { password: PASSWORD })
    const secret = decodeBase32(started.body.secret as string) ?? new Uint8Array()
    await operator.post('/api/auth/2fa/confirm', { code: codeFor(secret, 0) })
    const after = await operator.agent.get(NEVER_A_SITE_ROUTE)

    expect([before.status, before.body.error.code]).toEqual([403, 'auth.secondFactorRequired'])
    expect([after.status, after.body.error.code]).toEqual([404, 'route.notFound'])
  })

  it('asks an enrolled operator for a code, and starts no session until it comes', async () => {
    const { app } = await bootHosted()
    const { secret } = await enrol(app)
    const returning = await browser(app)

    const challenge = await returning.signIn()
    const midway = await returning.agent.get(NEVER_A_SITE_ROUTE)
    const finished = await returning.post('/api/auth/login/2fa', { code: codeFor(secret, 1) })
    const inside = await returning.agent.get(NEVER_A_SITE_ROUTE)

    expect(challenge.body).toEqual({ secondFactorRequired: true })
    expect(midway.status).toBe(401)
    expect(finished.status).toBe(200)
    expect(inside.status).toBe(404)
  })

  it('ends a half-finished sign-in at the fifth wrong code, even when the wrong codes arrive together', async () => {
    // The count is a port the container builds (`signInAttempts`), and the one place a ring-4 test
    // cannot see whether the line that hands it to the use case is there.
    const { app } = await bootHosted()
    const { secret } = await enrol(app)
    const returning = await browser(app)
    await returning.signIn()

    const together = await Promise.all(
      Array.from({ length: 8 }, () => returning.post('/api/auth/login/2fa', { code: '000000' })),
    )
    const answers = together.map((response) => response.body.error?.code)
    const right = await returning.post('/api/auth/login/2fa', { code: codeFor(secret, 1) })

    expect(answers.filter((code) => code === 'auth.invalidSecondFactor')).toHaveLength(4)
    expect(answers.filter((code) => code === 'auth.secondFactorExpired')).toHaveLength(4)
    expect(right.body.error.code).toBe('auth.secondFactorExpired')
  })

  it('refuses a code that has been used, on a fresh sign-in', async () => {
    const { app } = await bootHosted()
    const { secret } = await enrol(app)
    const code = codeFor(secret, 1)
    const first = await browser(app)
    await first.signIn()
    await first.post('/api/auth/login/2fa', { code })

    const replayer = await browser(app)
    await replayer.signIn()
    const replay = await replayer.post('/api/auth/login/2fa', { code })

    expect(replay.status).toBe(401)
    expect(replay.body.error.code).toBe('auth.invalidSecondFactor')
  })

  it('lets a recovery code in once, and only once', async () => {
    const { app } = await bootHosted()
    const { recoveryCodes } = await enrol(app)
    const first = await browser(app)
    await first.signIn()
    const used = await first.post('/api/auth/login/2fa', { recoveryCode: recoveryCodes[0] })
    const second = await browser(app)
    await second.signIn()

    const again = await second.post('/api/auth/login/2fa', { recoveryCode: recoveryCodes[0] })

    expect(used.status).toBe(200)
    expect(again.status).toBe(401)
  })

  it('keeps the factor working when SESSION_SECRET is rotated: the key is its own', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'eventslide-rotation-'))
    const bootAt = async (sessionSecret: string): Promise<Container> =>
      createContainer(
        loadConfig({
          NODE_ENV: 'test',
          LOG_LEVEL: 'fatal',
          DATABASE_PATH: join(dir, 'eventslide.sqlite'),
          MEDIA_ROOT: join(dir, 'media'),
          FFMPEG_PATH: join(dir, 'no-ffmpeg-here'),
          FFPROBE_PATH: join(dir, 'no-ffprobe-here'),
          SESSION_SECRET: sessionSecret,
          ...hostedBox(),
        }),
      )
    try {
      const before = await bootAt('a'.repeat(40))
      before.db.prepare('UPDATE users SET must_change_password = 0').run()
      const { secret } = await enrol(before.app)
      await before.dispose()

      const after = await bootAt('b'.repeat(40))
      container = after
      const returning = await browser(after.app)
      await returning.signIn()
      const finished = await returning.post('/api/auth/login/2fa', { code: codeFor(secret, 1) })

      expect(finished.status).toBe(200)
    } finally {
      await container?.dispose()
      container = null
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('writes no secret, code, recovery code or key into any table: the secret is encrypted and the codes are digests', async () => {
    const { app, db } = await bootHosted()
    const { secret, started, recoveryCodes } = await enrol(app)

    const stored = db.prepare('SELECT secret_enc FROM user_totp').get() as { secret_enc: string }
    expect(stored.secret_enc.split('.')).toHaveLength(3)

    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as {
      name: string
    }[]
    const planted = [
      started.body.secret as string,
      started.body.otpauthUri as string,
      Buffer.from(secret).toString('hex'),
      KEY.toString('base64'),
      KEY.toString('hex'),
      ...recoveryCodes,
      ...recoveryCodes.map((code) => code.replaceAll('-', '')),
    ]
    for (const { name } of tables) {
      const dump = JSON.stringify(db.prepare(`SELECT * FROM "${name}"`).all())
      for (const value of planted) expect(dump, `table ${name}`).not.toContain(value)
    }
  })

  it('audits the enrolment and the use of a recovery code, in the real log', async () => {
    const { app, db } = await bootHosted()
    const { recoveryCodes } = await enrol(app)
    const returning = await browser(app)
    await returning.signIn()
    await returning.post('/api/auth/login/2fa', { recoveryCode: recoveryCodes[0] })

    const actions = db.prepare('SELECT action FROM audit_log ORDER BY seq').all() as {
      action: string
    }[]

    expect(actions.map((row) => row.action)).toEqual([
      'account.secondFactorEnrolled',
      'account.recoveryCodeUsed',
    ])
  })
})

/**
 * An invitation, end to end through the real composition root (roadmap §10.3; free plan
 * G2-09, paid plan P3-10): a client is provisioned, its owner's address receives a link
 * through a relay in this process, and opening it creates the account — in SQLite, with the
 * real hasher — and nothing creates it sooner.
 *
 * Every ring below this one proves a piece against a fake or against one table. What only
 * this shows is that the pieces are the ones the box wires: that the acceptance transaction
 * is the SQLite adapter's, that the mail the relay received carries a token the database
 * holds only as a digest, and that the password chosen with it is the one the box signs in with.
 */
describe('createContainer: an invitation', () => {
  const OWNER = 'proprietaire@example.org'
  const PASSWORD = 'une-phrase-de-passe-neuve'

  const relays: SmtpSink[] = []
  afterEach(async () => {
    await Promise.all(relays.splice(0).map((relay) => relay.close()))
  })

  const bootWithRelay = async (): Promise<{ booted: Container; relay: SmtpSink }> => {
    const relay = await startSmtpSink()
    relays.push(relay)
    const booted = await boot({
      SMTP_URL: `smtp://127.0.0.1:${relay.port}`,
      MAIL_FROM: 'no-reply@photos.example.org',
      PUBLIC_URL: 'https://photos.example.org',
    })
    return { booted, relay }
  }

  const accountRow = (booted: Container) =>
    booted.db
      .prepare(
        'SELECT id, email_verified_at, must_change_password, site_role FROM users WHERE email = ?',
      )
      .get(OWNER) as
      | {
          id: string
          email_verified_at: string | null
          must_change_password: number
          site_role: string
        }
      | undefined

  const tokenIn = (relay: SmtpSink): string => {
    const text = parseMessage(relay.messages.at(-1)?.raw ?? '').text ?? ''
    const token = /\/invite\/([A-Za-z0-9_-]+)/.exec(text)?.[1]
    if (token === undefined) throw new Error('the relay received no invitation link')
    return token
  }

  it('mails the owner a link, creates no account until it is accepted, and then creates exactly one', async () => {
    const { booted, relay } = await bootWithRelay()

    const provisioned = await booted.usecases.provisionClientOwner({
      clientName: 'Camille et Sacha',
      ownerEmail: OWNER,
      locale: 'en',
      createdBy: null,
    })

    expect(provisioned.ok && provisioned.value.invitation.delivery).toBe('mail')
    await vi.waitFor(() => expect(relay.messages).toHaveLength(1))
    expect(relay.messages[0]?.envelopeTo).toEqual([OWNER])
    expect(parseMessage(relay.messages[0]?.raw ?? '').subject).toBe('You are invited to EventSlide')
    expect(accountRow(booted)).toBeUndefined()

    const token = tokenIn(relay)
    const preview = await booted.usecases.previewInvitation({ token })
    expect(preview.ok && preview.value).toMatchObject({ kind: 'client', role: 'owner' })
    expect(accountRow(booted)).toBeUndefined()

    const accepted = await booted.usecases.acceptInvitation({
      token,
      credentials: { password: PASSWORD, displayName: 'Camille' },
    })

    expect(accepted.ok).toBe(true)
    const account = accountRow(booted)
    expect(account).toMatchObject({ must_change_password: 0, site_role: 'none' })
    // A link that came through the mailbox proves the mailbox.
    expect(account?.email_verified_at).toMatch(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/)
    expect(
      booted.db.prepare('SELECT role FROM client_members WHERE user_id = ?').all(account?.id),
    ).toEqual([{ role: 'owner' }])
  })

  describe('with the terms of use (G2-20)', () => {
    const termsAccepted = (booted: Container) =>
      booted.db
        .prepare(
          "SELECT actor_user_id, actor_kind, subject_type, subject_id, client_id, details FROM audit_log WHERE action = 'account.termsAccepted'",
        )
        .all() as Record<string, unknown>[]

    const bootAsking = async (): Promise<{ booted: Container; token: string }> => {
      const relay = await startSmtpSink()
      relays.push(relay)
      const booted = await boot({
        SMTP_URL: `smtp://127.0.0.1:${relay.port}`,
        MAIL_FROM: 'no-reply@photos.example.org',
        PUBLIC_URL: 'https://photos.example.org',
        LEGAL_TERMS_URL: 'https://photos.example.org/legal/cgu',
        LEGAL_TERMS_VERSION: '2027-01',
      })
      await booted.usecases.provisionClientOwner({
        clientName: 'Camille et Sacha',
        ownerEmail: OWNER,
        locale: 'fr',
        createdBy: null,
      })
      await vi.waitFor(() => expect(relay.messages).toHaveLength(1))
      return { booted, token: tokenIn(relay) }
    }

    it('is wired from the configuration: the preview names the terms and an acceptance without the tick is refused', async () => {
      const { booted, token } = await bootAsking()

      const preview = await booted.usecases.previewInvitation({ token })
      const refused = await booted.usecases.acceptInvitation({
        token,
        credentials: { password: PASSWORD, displayName: 'Camille' },
      })

      expect(preview.ok && preview.value.terms).toEqual({
        url: 'https://photos.example.org/legal/cgu',
        version: '2027-01',
      })
      expect(!refused.ok && refused.error.code).toBe('terms.notAccepted')
      expect(accountRow(booted)).toBeUndefined()
      expect(termsAccepted(booted)).toEqual([])
    })

    it('records the version in the real log, as the account that accepted, filed under the client it joined', async () => {
      const { booted, token } = await bootAsking()

      const accepted = await booted.usecases.acceptInvitation({
        token,
        credentials: { password: PASSWORD, displayName: 'Camille' },
        termsAccepted: true,
      })

      expect(accepted.ok).toBe(true)
      const account = accountRow(booted)
      const clientId = (
        booted.db
          .prepare('SELECT client_id FROM client_members WHERE user_id = ?')
          .get(account?.id) as {
          client_id: string
        }
      ).client_id
      expect(termsAccepted(booted)).toEqual([
        {
          actor_user_id: account?.id,
          actor_kind: 'member',
          subject_type: 'account',
          subject_id: account?.id,
          client_id: clientId,
          details: JSON.stringify({ version: '2027-01' }),
        },
      ])
    })

    it('asks for nothing on a box that set neither setting, and writes no entry', async () => {
      const { booted, relay } = await bootWithRelay()
      await booted.usecases.provisionClientOwner({
        clientName: 'Camille et Sacha',
        ownerEmail: OWNER,
        locale: 'fr',
        createdBy: null,
      })
      await vi.waitFor(() => expect(relay.messages).toHaveLength(1))

      const accepted = await booted.usecases.acceptInvitation({
        token: tokenIn(relay),
        credentials: { password: PASSWORD, displayName: 'Camille' },
      })

      expect(accepted.ok).toBe(true)
      expect(termsAccepted(booted)).toEqual([])
    })

    it('asks for nothing on a box that set the address only, which is the footer link', async () => {
      const relay = await startSmtpSink()
      relays.push(relay)
      const booted = await boot({
        SMTP_URL: `smtp://127.0.0.1:${relay.port}`,
        MAIL_FROM: 'no-reply@photos.example.org',
        PUBLIC_URL: 'https://photos.example.org',
        LEGAL_TERMS_URL: 'https://photos.example.org/legal/cgu',
      })
      await booted.usecases.provisionClientOwner({
        clientName: 'Camille et Sacha',
        ownerEmail: OWNER,
        locale: 'fr',
        createdBy: null,
      })
      await vi.waitFor(() => expect(relay.messages).toHaveLength(1))

      const accepted = await booted.usecases.acceptInvitation({
        token: tokenIn(relay),
        credentials: { password: PASSWORD, displayName: 'Camille' },
      })

      expect(accepted.ok).toBe(true)
      expect(termsAccepted(booted)).toEqual([])
    })
  })

  it('signs the new account in with the password it chose, and refuses the link a second time', async () => {
    const { booted, relay } = await bootWithRelay()
    await booted.usecases.provisionClientOwner({
      clientName: 'Camille et Sacha',
      ownerEmail: OWNER,
      locale: 'fr',
      createdBy: null,
    })
    await vi.waitFor(() => expect(relay.messages).toHaveLength(1))
    const token = tokenIn(relay)

    await booted.usecases.acceptInvitation({
      token,
      credentials: { password: PASSWORD, displayName: 'Camille' },
    })
    const again = await booted.usecases.acceptInvitation({
      token,
      credentials: { password: 'un-autre-mot-de-passe-2026', displayName: 'Intrus' },
    })

    const signedIn = await booted.usecases.authenticateUser({ email: OWNER, password: PASSWORD })
    expect(signedIn.ok).toBe(true)
    expect(!again.ok && again.error.code).toBe('invitation.notFound')
  })

  it('keeps the token and the chosen password out of every table: the database holds only the digest', async () => {
    const { booted, relay } = await bootWithRelay()
    await booted.usecases.provisionClientOwner({
      clientName: 'Camille et Sacha',
      ownerEmail: OWNER,
      locale: 'fr',
      createdBy: null,
    })
    await vi.waitFor(() => expect(relay.messages).toHaveLength(1))
    const token = tokenIn(relay)
    await booted.usecases.acceptInvitation({
      token,
      credentials: { password: PASSWORD, displayName: 'Camille' },
    })

    const rows = booted.db.prepare('SELECT * FROM account_tokens').all() as Record<
      string,
      unknown
    >[]
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ purpose: 'invitation', delivery: 'mail', client_role: 'owner' })

    const tables = booted.db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all() as {
      name: string
    }[]
    for (const { name } of tables) {
      const dump = JSON.stringify(booted.db.prepare(`SELECT * FROM "${name}"`).all())
      expect(dump, `table ${name}`).not.toContain(token)
      expect(dump, `table ${name}`).not.toContain(PASSWORD)
    }
  })

  it('holds one cap for an address whoever writes to it: a host and the operator share one queue', async () => {
    const { booted } = await bootWithRelay()
    booted.db
      .prepare(
        `INSERT INTO users (id, email, password_hash, created_at, site_role)
         VALUES ('user-host', 'user-host@example.test', 'hash:x', ?, 'none')`,
      )
      .run(new Date().toISOString())
    const created = await booted.usecases.createEvent({
      ownerId: asUserId('user-host'),
      name: 'Camille & Sacha',
    })
    if (!created.ok) throw new Error(`fixture rejected: ${created.error.code}`)

    // Three invitations to the address by the host and three by the operator, all at once: the
    // cap is five an hour for the address, whoever writes. Two issuers would be two queues, and
    // the six would each count zero before any was written.
    const writes = [
      ...Array.from({ length: 3 }, () =>
        booted.usecases.registerModerator({
          eventId: created.value.id,
          actorId: asUserId('user-host'),
          email: OWNER,
          locale: 'fr',
        }),
      ),
      ...Array.from({ length: 3 }, (_unused, index) =>
        booted.usecases.provisionClientOwner({
          clientName: `Client ${index}`,
          ownerEmail: OWNER,
          locale: 'fr',
          createdBy: null,
        }),
      ),
    ]
    const results = await Promise.all(writes)

    expect(results.filter((result) => result.ok)).toHaveLength(5)
    expect(results.filter((result) => !result.ok)).toHaveLength(1)
  })

  it('on a box with no relay hands the link to the operator, and accepting it proves nothing about the mailbox', async () => {
    const booted = await boot({ PUBLIC_URL: 'https://photos.example.org' })

    const provisioned = await booted.usecases.provisionClientOwner({
      clientName: 'Camille et Sacha',
      ownerEmail: OWNER,
      locale: 'fr',
      createdBy: null,
    })

    const invitation = provisioned.ok ? provisioned.value.invitation : null
    expect(invitation?.delivery).toBe('link')
    const link = invitation !== null && 'link' in invitation ? invitation.link : ''
    expect(link).toMatch(/^https:\/\/photos\.example\.org\/invite\/[A-Za-z0-9_-]{43}$/)

    await booted.usecases.acceptInvitation({
      token: link.split('/invite/')[1] ?? '',
      credentials: { password: PASSWORD, displayName: 'Camille' },
    })

    expect(accountRow(booted)?.email_verified_at).toBeNull()
  })
})

/**
 * `OPERATOR_RESET_LINKS` and the operator guard's use cases, over the real adapters (G2-12 /
 * P3-14).
 *
 * What `env.test.ts` and the use cases' own files cannot see is the two lines that hand the
 * parsed word to `issuePasswordResetForAccount`: `container.ts` building the policy and
 * `usecases.ts` reading it. A mode written there as a constant passes both of those suites, and
 * the one that matters is the default: `mailOnly` on every box. So each case below boots a box
 * and drives a reset through it, and the two modes answer differently.
 */
describe('createContainer: the operator guard', () => {
  const OPERATOR = 'operateur@example.org'
  const CAMILLE = 'camille@example.org'
  const SACHA = 'sacha@example.org'
  const PASSWORD = 'un-mot-de-passe-solide-2026'

  const bootBox = async (extra: Record<string, string> = {}): Promise<Container> => {
    const booted = await boot({
      SITE_ADMIN: 'on',
      PUBLIC_URL: 'https://photos.example.org',
      BOOTSTRAP_OWNER_EMAIL: OPERATOR,
      BOOTSTRAP_OWNER_PASSWORD: PASSWORD,
      ...extra,
    })
    booted.db.prepare('UPDATE users SET must_change_password = 0').run()
    return booted
  }

  const idOf = (booted: Container, email: string) =>
    asUserId(
      (booted.db.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: string }).id,
    )

  const tokenOf = (link: string): string => link.split('/invite/')[1] ?? ''

  /** A client whose first owner, Camille, has accepted the operator's invitation. */
  const clientWithOwner = async (booted: Container) => {
    const provisioned = await booted.usecases.provisionClientOwner({
      clientName: 'Camille et Sacha',
      ownerEmail: CAMILLE,
      locale: 'fr',
      createdBy: idOf(booted, OPERATOR),
    })
    if (!provisioned.ok || provisioned.value.invitation.delivery !== 'link') {
      throw new Error('fixture')
    }
    const accepted = await booted.usecases.acceptInvitation({
      token: tokenOf(provisioned.value.invitation.link),
      credentials: { password: PASSWORD, displayName: 'Camille' },
    })
    if (!accepted.ok) throw new Error('fixture')
    return { clientId: provisioned.value.clientId, camille: accepted.value.userId }
  }

  /** Sacha, a second owner, let in the way R1 says: invited by the operator, approved by Camille. */
  const secondOwner = async (booted: Container) => {
    const { clientId, camille } = await clientWithOwner(booted)
    const invited = await booted.usecases.inviteToClientAsOperator({
      actorId: idOf(booted, OPERATOR),
      clientId,
      email: SACHA,
      role: 'owner',
      locale: 'fr',
    })
    if (!invited.ok || invited.value.delivery !== 'link') throw new Error('fixture')
    const token = tokenOf(invited.value.link)

    const early = await booted.usecases.acceptInvitation({
      token,
      credentials: { password: PASSWORD, displayName: 'Sacha' },
    })
    await booted.usecases.approveInvitation({
      actorId: camille,
      invitationId: invited.value.invitationId,
    })
    const accepted = await booted.usecases.acceptInvitation({
      token,
      credentials: { password: PASSWORD, displayName: 'Sacha' },
    })
    if (!accepted.ok) throw new Error('fixture')
    return { clientId, camille, sacha: accepted.value.userId, early, pending: invited.value }
  }

  it('R1: an invitation into a client that already has a member waits for its owner, and opens when the owner approves it', async () => {
    const booted = await bootBox()

    const { early, pending, sacha, clientId } = await secondOwner(booted)

    expect(pending.pendingApproval).toBe(true)
    expect(!early.ok && early.error.code).toBe('invitation.notFound')
    expect(
      booted.db
        .prepare('SELECT role FROM client_members WHERE client_id = ? AND user_id = ?')
        .get(clientId, sacha),
    ).toEqual({ role: 'owner' })
  })

  it('R2: with nothing set, a box with no mail relay issues no link for an operator, and writes no reset', async () => {
    const booted = await bootBox()
    const { camille } = await clientWithOwner(booted)

    const result = await booted.usecases.issuePasswordResetForAccount({
      actorId: idOf(booted, OPERATOR),
      userId: camille,
      locale: 'fr',
    })

    expect(!result.ok && result.error.code).toBe('reset.mailerRequired')
    expect(
      booted.db
        .prepare("SELECT COUNT(*) AS n FROM account_tokens WHERE purpose = 'passwordReset'")
        .get(),
    ).toEqual({ n: 0 })
  })

  it('R2: with OPERATOR_RESET_LINKS=copyLinkWithOwnerApproval the operator is handed a link only after another owner approved, and only once', async () => {
    const booted = await bootBox({ OPERATOR_RESET_LINKS: 'copyLinkWithOwnerApproval' })
    const { camille, sacha } = await secondOwner(booted)
    const operator = idOf(booted, OPERATOR)

    const asked = await booted.usecases.issuePasswordResetForAccount({
      actorId: operator,
      userId: camille,
      locale: 'fr',
    })
    expect(asked.ok && asked.value.delivery).toBe('pendingApproval')
    const approvalId =
      asked.ok && asked.value.delivery === 'pendingApproval' ? asked.value.approvalId : null
    if (approvalId === null) throw new Error('fixture')

    const redeem = () =>
      booted.usecases.issuePasswordResetForAccount({
        actorId: operator,
        userId: camille,
        locale: 'fr',
        approvalId,
      })
    const early = await redeem()
    const byTheAccount = await booted.usecases.approvePasswordReset({
      actorId: camille,
      requestId: approvalId,
    })
    await booted.usecases.approvePasswordReset({ actorId: sacha, requestId: approvalId })
    const handed = await redeem()
    const again = await redeem()

    expect(!early.ok && early.error.code).toBe('reset.requestNotFound')
    expect(!byTheAccount.ok && byTheAccount.error.kind).toBe('forbidden')
    expect(handed.ok && handed.value.delivery).toBe('link')
    expect(!again.ok && again.error.code).toBe('reset.requestNotFound')
    const link = handed.ok && handed.value.delivery === 'link' ? handed.value.link : ''
    const reset = await booted.usecases.resetPassword({
      token: link.split('/password/reset/')[1] ?? '',
      newPassword: 'un-tout-nouveau-mot-de-passe',
    })
    expect(reset.ok).toBe(true)
  })

  it('writes the lines a client reads, in its own log, and none of them holds an address or a link', async () => {
    const booted = await bootBox({ OPERATOR_RESET_LINKS: 'copyLinkWithOwnerApproval' })
    const { clientId, camille } = await secondOwner(booted)
    await booted.usecases.issuePasswordResetForAccount({
      actorId: idOf(booted, OPERATOR),
      userId: camille,
      locale: 'fr',
    })

    const lines = booted.db
      .prepare('SELECT action, details FROM audit_log WHERE client_id = ? ORDER BY seq')
      .all(clientId) as { action: string; details: string }[]
    expect(lines.map((line) => line.action)).toEqual([
      // The client's first two lines, written by `provisionClientOwner` (G2-18, G2-14): its
      // ceilings, and the owner's invitation; then the operator's own invitation into it, waiting.
      'client.created',
      'invitation.issued',
      'invitation.issued',
      'invitation.approved',
      'account.resetRequested',
    ])
    expect(JSON.stringify(lines)).not.toMatch(/example\.org|\/invite\/|\/password\/reset\//)
  })
})

/**
 * The operator's namespace, end to end, through the **real** container (G2-14 / P3-13): the real
 * session, gate and step-up, the real use cases and the real SQLite adapters, including the
 * read model, which no other test reaches through the composition root.
 *
 * `siteRoutes.*.test.ts` hold every rule at ring 4 over a harness that wires the use cases
 * itself; what only this boot can break is **the wiring**: a use case left out of the bag the
 * routes read, `SqliteSiteOverview` never given to the listings, a step-up the real session does
 * not carry. One journey, in the order an operator lives it: confirm, open a client, read it
 * back, change a ceiling with a reason, read the log.
 */
describe('createContainer: the operator’s API is wired end to end (G2-14)', () => {
  const OPERATOR = 'operateur@example.org'
  const PASSWORD = 'un-mot-de-passe-solide'

  const signedInOperator = async (booted: Container) => {
    // A bootstrapped owner must choose a new password before anything else; not what is under test.
    booted.db.prepare('UPDATE users SET must_change_password = 0').run()
    const agent = request.agent(booted.app)
    const first = await agent.get('/api/auth/me')
    const cookie = (first.headers['set-cookie'] as unknown as string[] | undefined)?.find((c) =>
      c.startsWith(`${CSRF_COOKIE}=`),
    )
    let csrf = decodeURIComponent(cookie?.slice(CSRF_COOKIE.length + 1).split(';')[0] ?? '')
    const login = await agent
      .post('/api/auth/login')
      .set(CSRF_HEADER, csrf)
      .send({ email: OPERATOR, password: PASSWORD })
    expect(login.status, JSON.stringify(login.body)).toBe(200)
    // The login rotates the token: the one that follows it is the one to echo.
    const rotated = (login.headers['set-cookie'] as unknown as string[] | undefined)?.find((c) =>
      c.startsWith(`${CSRF_COOKIE}=`),
    )
    csrf = decodeURIComponent(rotated?.slice(CSRF_COOKIE.length + 1).split(';')[0] ?? csrf)
    return { agent, csrf }
  }

  it('opens a client, reads it back through the real read model, and logs a ceiling change with its reason', async () => {
    const booted = await boot({
      SITE_ADMIN: 'on',
      BOOTSTRAP_OWNER_EMAIL: OPERATOR,
      BOOTSTRAP_OWNER_PASSWORD: PASSWORD,
    })
    const { agent, csrf } = await signedInOperator(booted)

    // A write before any confirmation is refused, and says why.
    const unconfirmed = await agent
      .post('/api/site/clients')
      .set(CSRF_HEADER, csrf)
      .send({ clientName: 'Atelier Lumière', ownerEmail: 'proprietaire@example.org' })
    expect([unconfirmed.status, unconfirmed.body.error.code]).toEqual([403, 'auth.stepUpRequired'])

    const confirmed = await agent
      .post('/api/auth/step-up')
      .set(CSRF_HEADER, csrf)
      .send({ password: PASSWORD })
    expect(confirmed.status, JSON.stringify(confirmed.body)).toBeLessThan(300)

    const opened = await agent
      .post('/api/site/clients')
      .set(CSRF_HEADER, csrf)
      .send({ clientName: 'Atelier Lumière', ownerEmail: 'proprietaire@example.org' })
    expect(opened.status, JSON.stringify(opened.body)).toBe(201)
    // No relay on this box: the operator is handed the link to pass on.
    expect(opened.body.invitation.delivery).toBe('link')

    const listed = await agent.get('/api/site/clients')
    expect(listed.body.items).toHaveLength(1)
    expect(listed.body.items[0]).toMatchObject({
      id: opened.body.clientId,
      name: 'Atelier Lumière',
      usage: { eventCount: 0, memberCount: 0, usedBytes: 0 },
    })

    const changed = await agent
      .put(`/api/site/clients/${opened.body.clientId as string}/ceilings`)
      .set(CSRF_HEADER, csrf)
      .send({ ceilings: { maxEvents: 3 }, reason: 'Forfait mis à jour' })
    expect(changed.status, JSON.stringify(changed.body)).toBe(200)

    const refused = await agent
      .put(`/api/site/clients/${opened.body.clientId as string}/ceilings`)
      .set(CSRF_HEADER, csrf)
      .send({ ceilings: { maxEvents: 4 } })
    expect([refused.status, refused.body.error.code]).toEqual([400, 'request.invalid'])

    // The rest of the namespace, through the same bag: every route reaches a use case that exists.
    const clientPath = `/api/site/clients/${opened.body.clientId as string}`
    const renamed = await agent
      .patch(clientPath)
      .set(CSRF_HEADER, csrf)
      .send({ name: 'Atelier Lumière, rebaptisé' })
    expect(renamed.status, JSON.stringify(renamed.body)).toBe(204)

    const events = await agent.get(`${clientPath}/events`)
    expect([events.status, events.body]).toEqual([200, { items: [], next: null }])

    const accounts = await agent.get('/api/site/accounts')
    expect(accounts.body.items.map((row: { email: string }) => row.email)).toEqual([OPERATOR])

    // The customer's invitation is still waiting, so a second one waits too (R1).
    const invited = await agent
      .post(`${clientPath}/invitations`)
      .set(CSRF_HEADER, csrf)
      .send({ email: 'collegue@example.org', role: 'member' })
    expect(invited.status, JSON.stringify(invited.body)).toBe(201)
    expect(invited.body.invitation.pendingApproval).toBe(true)

    // No relay and the default mode: a reset is refused, by the real use case.
    const accountId = accounts.body.items[0].id as string
    const asked = await agent
      .post(`/api/site/accounts/${accountId}/password-reset`)
      .set(CSRF_HEADER, csrf)
      .send({})
    expect([asked.status, asked.body.error.code]).toEqual([409, 'reset.mailerRequired'])

    const log = await agent.get('/api/site/audit')
    expect(log.body.items.map((entry: { action: string }) => entry.action)).toEqual([
      'invitation.issued',
      'client.renamed',
      'client.ceilingsChanged',
      'invitation.issued',
      'client.created',
    ])
    expect(log.body.items[2].details.reason).toBe('Forfait mis à jour')
  })
})

/**
 * The boot warning about the audit retention default (3.3): `warnAuditRetentionDefault` is proven
 * at ring 2; only this boot shows the composition root asking the real log, with the real
 * configuration, before the sweeper exists.
 */
describe('createContainer: the audit retention default warning', () => {
  const PRODUCTION = {
    NODE_ENV: 'production',
    LOG_LEVEL: 'warn',
    PUBLIC_URL: 'https://photos.example.com',
    SESSION_SECRET: 'f3b1c9d7e5a2408c9b6d1e4f7a0c3b5d8e2f6a19c4d7b0e3',
    GUEST_TOKEN_SECRET: '9a7c5e3b1d8f6042ae1c3b5d7f9014682a4c6e8b0d2f4a6c',
    TRUST_PROXY_HOPS: '1',
  }

  /** Boots twice on one database: the first plants a row two years old, the second is captured. */
  const secondBoot = async (extra: Record<string, string>): Promise<string> => {
    workDir = await mkdtemp(join(tmpdir(), 'eventslide-container-'))
    const env = {
      ...PRODUCTION,
      DATABASE_PATH: join(workDir, 'eventslide.sqlite'),
      MEDIA_ROOT: join(workDir, 'media'),
      FFMPEG_PATH: join(workDir, 'no-ffmpeg-here'),
      FFPROBE_PATH: join(workDir, 'no-ffprobe-here'),
      ...extra,
    }
    const first = await createContainer(loadConfig({ ...env, LOG_LEVEL: 'fatal' }))
    first.db
      .prepare(
        `INSERT INTO audit_log (at, actor_kind, action, subject_type, subject_id)
              VALUES ('2020-01-01T00:00:00.000Z', 'system', 'client.suspended', 'client', 'c1')`,
      )
      .run()
    await first.dispose()

    return captureDescriptorOutputWhile(async () => {
      container = await createContainer(loadConfig(env))
    })
  }

  it('warns, naming the variable, when it is unset and a row is older than a year', async () => {
    const output = await secondBoot({})

    expect(output).toContain('AUDIT_RETENTION_DAYS is not set')
  })

  it('says nothing when the operator set the variable', async () => {
    const output = await secondBoot({ AUDIT_RETENTION_DAYS: '365' })

    expect(output).not.toContain('AUDIT_RETENTION_DAYS is not set')
  })
})

/**
 * The reveal gate of the disposable-camera mode (spec 23) through the real composition root, over a
 * database written by a build that did not have it, in both modes of `SITE_ADMIN` (surface, never
 * schema): **no migration**, the event with no `reveal` key reads as off and serves its published
 * photograph, and the same evening with the mode on serves none (and no identifier) until its hour.
 */
describe('createContainer: the reveal gate on a database that predates it', () => {
  const OLD_SLUG = 'mariage-existant'
  const NEW_SLUG = 'appareil-jetable'

  it.each(['off', 'on'] as const)(
    'reads an old event as off, holds back a new one until its hour, with SITE_ADMIN=%s',
    async (mode) => {
      workDir = await mkdtemp(join(tmpdir(), 'eventslide-container-'))
      const databasePath = join(workDir, 'eventslide.sqlite')
      const old = openDatabase({ path: databasePath })
      migrate(old, migrations)
      old
        .prepare(
          `INSERT INTO users (id, email, password_hash, created_at)
                VALUES ('u-host', 'hote@example.test', 'hash:x', '2026-06-20T11:00:00.000Z')`,
        )
        .run()
      const hourFromNow = new Date(Date.now() + 3_600_000)
      const events = new SqliteEventRepository(old)
      await events.save(
        anEvent({ id: 'evt-old', ownerId: 'u-host', slug: OLD_SLUG, joinCode: 'H7K2QM' }),
      )
      await events.save(
        anEvent({
          id: 'evt-new',
          ownerId: 'u-host',
          slug: NEW_SLUG,
          joinCode: 'Z3N9PT',
          settings: { reveal: { enabled: true, at: hourFromNow, film: true } },
        }),
      )
      // What a build before the gate wrote: no `reveal` key at all.
      const stored = old.prepare('SELECT settings FROM events WHERE id = ?').get('evt-old') as {
        settings: string
      }
      const { reveal: _gone, ...before } = JSON.parse(stored.settings) as Record<string, unknown>
      old
        .prepare('UPDATE events SET settings = ? WHERE id = ?')
        .run(JSON.stringify(before), 'evt-old')
      const photos = new SqlitePhotoRepository(old)
      for (const [id, eventId] of [
        ['p-old', 'evt-old'],
        ['p-new', 'evt-new'],
      ] as const) {
        await photos.save(
          aPhoto({
            id,
            eventId,
            status: 'published',
            author: { kind: 'host', id: 'u-host' },
          }),
        )
      }
      const applied = status(old, migrations).applied.length
      closeDatabase(old)

      container = await createContainer(
        loadConfig({
          NODE_ENV: 'test',
          LOG_LEVEL: 'fatal',
          DATABASE_PATH: databasePath,
          MEDIA_ROOT: join(workDir, 'media'),
          FFMPEG_PATH: join(workDir, 'no-ffmpeg-here'),
          FFPROBE_PATH: join(workDir, 'no-ffprobe-here'),
          SITE_ADMIN: mode,
        }),
      )
      const { db, app } = container

      // Nothing new to apply: the mode is a key of the settings JSON.
      expect(status(db, migrations).applied).toHaveLength(applied)
      const oldWall = await request(app).get(`/api/events/${OLD_SLUG}/wall`)
      expect(oldWall.body.items.map((item: { id: string }) => item.id)).toEqual(['p-old'])
      expect(oldWall.body.reveal).toMatchObject({ enabled: false, revealed: true, atMs: null })

      const newWall = await request(app).get(`/api/events/${NEW_SLUG}/wall`)
      expect(newWall.body.items).toEqual([])
      expect(newWall.body.reveal).toMatchObject({
        enabled: true,
        revealed: false,
        atMs: hourFromNow.getTime(),
        film: true,
        readyCount: 1,
      })
      // Neither the photograph's identifier nor its address leaves the box before the hour.
      expect(JSON.stringify(newWall.body)).not.toContain('p-new')
    },
  )
})

/**
 * The voice messages of the guestbook (spec 25) reach the real composition root: the audio
 * transcoder is the Null Object until its adapter exists, the reservation reaper takes the stale
 * voices as well as the stale clips, and the media sweep names a recording by its row. Each of the
 * three is a line of `container.ts` or `usecases.*.ts` that a use case over fakes cannot reach, and
 * a line left out of any of them is silent: a voice message that cannot be staged says so, a
 * reservation nothing reaps keeps a guest's place for good, and a sweep that does not know voices
 * collects every recording an hour after it is made.
 *
 * Both modes of `SITE_ADMIN`, which decides surface and never schema.
 */
describe.each(['off', 'on'] as const)('createContainer: voice messages, SITE_ADMIN=%s', (mode) => {
  const EVENT_ID = 'evt-voices'
  const GUEST_ID = 'guest-1'
  const FIVE_MINUTES_AND_ONE = 5 * 60_000 + 1_000
  const HASH_A = 'a'.repeat(64)
  const HASH_B = 'b'.repeat(64)

  const bootWithEvent = async (): Promise<Container> => {
    const booted = await boot({ SITE_ADMIN: mode })
    booted.db
      .prepare(
        `INSERT INTO users (id, email, password_hash, created_at)
         VALUES ('u-host', 'hote@example.test', 'hash:x', '2026-06-20T11:00:00.000Z')`,
      )
      .run()
    await new SqliteEventRepository(booted.db).save(
      anEvent({
        id: EVENT_ID,
        ownerId: 'u-host',
        slug: 'mariage-voix',
        joinCode: 'V0ICE2',
        status: 'live',
        settings: { allowGuestbook: true, guestbookVoice: { enabled: true } },
      }),
    )
    booted.db
      .prepare(
        `INSERT INTO guests (id, event_id, display_name, joined_at, last_seen_at)
         VALUES (?, ?, NULL, '2026-06-20T11:00:00.000Z', '2026-06-20T11:00:00.000Z')`,
      )
      .run(GUEST_ID, EVENT_ID)
    return booted
  }

  const insertVoice = (
    booted: Container,
    id: string,
    state: 'reserved' | 'ready',
    queuedAt: Date,
    hashes: { readonly source: string; readonly audio?: string },
  ): void => {
    booted.db
      .prepare(
        `INSERT INTO guestbook_entries (id, event_id, guest_id, body, status, created_at)
         VALUES (?, ?, ?, '', 'pending', ?)`,
      )
      .run(id, EVENT_ID, GUEST_ID, queuedAt.toISOString())
    booted.db
      .prepare(
        `INSERT INTO guestbook_voices (entry_id, event_id, state, source_hash, source_byte_size,
                                       audio_hash, audio_byte_size, duration_ms, queued_at)
         VALUES (?, ?, ?, ?, 9, ?, ?, ?, ?)`,
      )
      .run(
        id,
        EVENT_ID,
        state,
        hashes.source,
        hashes.audio ?? null,
        hashes.audio === undefined ? null : 5,
        hashes.audio === undefined ? null : 3_000,
        queuedAt.toISOString(),
      )
  }

  const voiceRows = (booted: Container): number =>
    (
      booted.db.prepare(`SELECT COUNT(*) AS n FROM guestbook_voices`).get() as {
        readonly n: number
      }
    ).n

  it('refuses a voice message before any byte when the box has no audio encoder, and stays ready', async () => {
    const booted = await bootWithEvent()
    // A WebM header: the signature is recognised, so the refusal is the box's and not the file's.
    const webm = Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x02, 0x03, 0x04])

    const result = await booted.usecases.stageGuestbookVoice({
      eventId: asEventId(EVENT_ID),
      guestId: asGuestId(GUEST_ID),
      file: { bytes: webm },
    })

    expect(!result.ok && result.error.code).toBe('voice.transcoderUnavailable')
    expect(voiceRows(booted)).toBe(0)
    expect((await request(booted.app).get('/api/ready')).status).toBe(200)
  })

  it('wires the reservation reaper to the voices: a stale reservation goes, a fresh one stays', async () => {
    const booted = await bootWithEvent()
    const stale = new Date(Date.now() - FIVE_MINUTES_AND_ONE)
    insertVoice(booted, 'v-stale', 'reserved', stale, { source: HASH_A })
    insertVoice(booted, 'v-fresh', 'reserved', new Date(), { source: HASH_B })

    const outcome = await booted.reservationReaper.runOnce()

    expect(outcome.status).toBe('completed')
    expect(
      booted.db.prepare(`SELECT entry_id FROM guestbook_voices ORDER BY entry_id`).all(),
    ).toEqual([{ entry_id: 'v-fresh' }])
    expect(booted.db.prepare(`SELECT id FROM guestbook_entries ORDER BY id`).all()).toEqual([
      { id: 'v-fresh' },
    ])
  })

  it('wires the media sweep to the voices: a recording a row names survives, one nobody names goes', async () => {
    const booted = await bootWithEvent()
    const old = new Date(Date.now() - 24 * 3_600_000)
    insertVoice(booted, 'v-ready', 'ready', old, { source: HASH_A, audio: HASH_B })
    const media = createFsMediaStore({ root: join(workDir ?? '', 'media') })
    const kept = ContentHash.create(HASH_B)
    const orphan = ContentHash.create('c'.repeat(64))
    if (!kept.ok || !orphan.ok) throw new Error('fixture')
    const eventId = asEventId(EVENT_ID)
    await media.put(eventId, kept.value, 'voice', Uint8Array.of(1, 2, 3))
    await media.put(eventId, orphan.value, 'voice', Uint8Array.of(4, 5))
    for (const hash of [kept.value, orphan.value]) {
      await utimes(
        join(workDir ?? '', 'media', ...mediaObjectPath(EVENT_ID, hash.value, 'voice').split('/')),
        old,
        old,
      )
    }

    const report = await booted.usecases.sweepOrphanedMedia()

    expect(report.collected).toBe(1)
    expect(await media.exists(eventId, kept.value, 'voice')).toBe(true)
    expect(await media.exists(eventId, orphan.value, 'voice')).toBe(false)
  })
})

describe('createContainer: PRAGMA optimize (review finding S3)', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('optimizes the live connection on dispose, before the checkpoint', async () => {
    const booted = await boot({})
    const pragma = vi.spyOn(booted.db, 'pragma')

    await booted.dispose()

    const statements = pragma.mock.calls.map(([sql]) => sql)
    expect(statements).toContain('optimize')
    expect(statements.indexOf('optimize')).toBeLessThan(
      statements.findIndex((sql) => sql.startsWith('wal_checkpoint')),
    )
  })

  it('wires the daily pass to the live connection', async () => {
    const booted = await boot({})
    const pragma = vi.spyOn(booted.db, 'pragma')

    const outcome = await booted.dbOptimizer.runOnce()

    expect(outcome.status).toBe('completed')
    expect(pragma).toHaveBeenCalledWith('optimize')
  })

  it('stops the daily timer on dispose, so none outlives the database', async () => {
    const booted = await boot({})
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })

    booted.dbOptimizer.start()
    expect(vi.getTimerCount()).toBe(1)
    await booted.dispose()

    expect(vi.getTimerCount()).toBe(0)
  })
})

describe("createContainer: the operator's server monitor (spec 44)", () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('reads the real box: its version, its disks, the upload gates bound by the server and one sample', async () => {
    const booted = await boot({})
    await booted.serverSampler.runOnce()

    const result = await booted.usecases.getServerStatus({ requestSecure: false })

    expect(result.ok).toBe(true)
    if (!result.ok) return
    const status = result.value
    expect(status.identity.appVersion).toBe(appVersion())
    expect(status.identity.nodeVersion).toBe(process.version)
    expect(status.disk.media).not.toBeNull()
    expect(status.disk.database?.sameDiskAsMedia).toBe(true)
    expect(status.now.uploads.photosMax).toBeGreaterThan(0)
    expect(status.now.uploads.clipsMax).toBeGreaterThan(0)
    expect(status.now.photoProcessing.limit).toBeGreaterThan(0)
    expect(status.history).toHaveLength(1)
    expect(status.diskTrend.days).toHaveLength(1)
  })

  it('counts the requests the server answers', async () => {
    const booted = await boot({})
    const read = async () => {
      const result = await booted.usecases.getServerStatus({ requestSecure: false })
      if (!result.ok) throw new Error('status failed')
      return result.value.http
    }
    expect((await read()).medianMs).toBe(0)

    await request(booted.app).get('/api/about')

    expect((await read()).medianMs).toBeGreaterThan(0)
  })

  it('stops the minute timer on dispose, so none outlives the database', async () => {
    const booted = await boot({})
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })

    booted.serverSampler.start()
    expect(vi.getTimerCount()).toBe(1)
    await booted.dispose()

    expect(vi.getTimerCount()).toBe(0)
  })
})
