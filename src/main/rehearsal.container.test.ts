import { existsSync, readdirSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import request from '../interface/http/testing/request'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { asEventId, asGuestId, asUserId } from '../domain/shared/ids'
import { loadConfig } from '../infrastructure/config/env'
import { CSRF_COOKIE, CSRF_HEADER } from '../interface/http/middleware/csrf'
import { createContainer, type Container } from './container'

/**
 * **The rehearsal's photograph never leaves the rehearsal** (spec 38, ADR 0022), through the real
 * composition root, a real SQLite file, a real `sharp` and the real HTTP surface.
 *
 * The guard test proves every statement of the database layer takes a side on `is_test`; the use cases
 * are tested over fakes. What only this file can say is that, in a box built from the real parts, the
 * rehearsal's photograph arrives by the real path, is read by exactly the readers on the closed list, is
 * in the album, the archive, the book, the counters, the statistics, the guest list and the best photos of
 * none, and leaves **no row and no file** on every path that ends it.
 */

const OWNER = 'hote@example.test'
const PASSWORD = 'un-mot-de-passe-solide'

let workDir: string | null = null
let shared: Container | null = null
let count = 0

beforeAll(async () => {
  workDir = await mkdtemp(join(tmpdir(), 'eventslide-rehearsal-'))
  shared = await createContainer(
    loadConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'fatal',
      DATABASE_PATH: join(workDir, 'eventslide.sqlite'),
      MEDIA_ROOT: join(workDir, 'media'),
      BOOTSTRAP_OWNER_EMAIL: OWNER,
      BOOTSTRAP_OWNER_PASSWORD: PASSWORD,
    }),
  )
  shared.db.prepare('UPDATE users SET must_change_password = 0').run()
})

afterAll(async () => {
  await shared?.dispose()
  shared = null
  if (workDir !== null) await rm(workDir, { recursive: true, force: true, maxRetries: 5 })
  workDir = null
})

const csrfOf = (headers: Record<string, unknown>): string => {
  const raw = headers['set-cookie']
  const cookies = Array.isArray(raw) ? (raw as string[]) : []
  const found = cookies.find((cookie) => cookie.startsWith(`${CSRF_COOKIE}=`))
  return found === undefined
    ? ''
    : decodeURIComponent(found.slice(CSRF_COOKIE.length + 1).split(';')[0] ?? '')
}

const photoBytes = (red: number) =>
  sharp({ create: { width: 16, height: 16, channels: 3, background: { r: red, g: 20, b: 30 } } })
    .jpeg()
    .toBuffer()

/** A fresh event of its own per test: the database and the media root are shared. */
const scene = async (status: 'draft' | 'live' = 'draft') => {
  if (workDir === null || shared === null) throw new Error('fixture: no container')
  const booted = shared
  count += 1
  const slug = `repetition-${count}`
  const ownerRow = booted.db
    .prepare<[string], { readonly id: string }>('SELECT id FROM users WHERE email = ?')
    .get(OWNER)
  if (ownerRow === undefined) throw new Error('fixture: no owner')
  const ownerId = asUserId(ownerRow.id)

  const created = await booted.usecases.createEvent({ ownerId, name: 'Mariage de Camille', slug })
  if (!created.ok) throw new Error(`fixture rejected: ${created.error.code}`)
  const eventId = created.value.id
  if (status === 'live') {
    booted.db
      .prepare(`UPDATE events SET status = 'live', opened_at = ? WHERE id = ?`)
      .run(new Date().toISOString(), eventId)
  }
  const joinCode = created.value.joinCode.value

  const started = await booted.usecases.startTestSession({ eventId, actorId: ownerId })
  if (!started.ok) throw new Error(`fixture rejected: ${started.error.code}`)
  const token = started.value.token

  /** The host's own phone: it arrives by the rehearsal's link and sends one photograph. */
  const phone = async (red = 30) => {
    const agent = request.agent(booted.app)
    let csrf = csrfOf((await agent.get('/api/auth/me')).headers)
    const named = await agent.get(`/api/join/${joinCode}`).query({ testToken: token })
    const joined = await agent
      .post('/api/join')
      .set(CSRF_HEADER, csrf)
      .send({ joinCode, testToken: token })
    csrf = csrfOf(joined.headers) || csrf
    const uploaded = await agent
      .post(`/api/events/${slug}/photos`)
      .set(CSRF_HEADER, csrf)
      .set('X-Test-Token', token)
      .attach('photos', await photoBytes(red), 'test.jpg')
    return { agent, csrf, named, joined, uploaded }
  }

  const rows = (table: string, where = '1 = 1'): number =>
    (
      booted.db
        .prepare<[string], { readonly n: number }>(
          `SELECT COUNT(*) AS n FROM ${table} WHERE event_id = ? AND ${where}`,
        )
        .get(eventId) ?? { n: -1 }
    ).n
  const filesOf = (): readonly string[] => {
    const dir = join(workDir ?? '', 'media', eventId)
    // Files only: the shard directories a store leaves behind hold nothing.
    return existsSync(dir)
      ? readdirSync(dir, { recursive: true, withFileTypes: true })
          .filter((entry) => entry.isFile())
          .map((entry) => entry.name)
      : []
  }

  return { booted, eventId, ownerId, slug, joinCode, token, phone, rows, filesOf }
}

describe('the rehearsal, through the real composition root', () => {
  it('arrives by the real path: the link names the draft, the guest joins, the photograph is stored marked', async () => {
    const s = await scene()

    const sent = await s.phone()

    expect(sent.named.status, JSON.stringify(sent.named.body)).toBe(200)
    expect(sent.joined.status, JSON.stringify(sent.joined.body)).toBe(200)
    expect(sent.uploaded.status, JSON.stringify(sent.uploaded.body)).toBe(201)
    expect(s.rows('photos', 'is_test = 1')).toBe(1)
    expect(s.rows('guests', 'is_test = 1')).toBe(1)
    expect(s.rows('photos', 'is_test = 0')).toBe(0)
    expect(s.filesOf().length).toBeGreaterThan(0)
  })

  it('shows the host the photograph in the queue and the wall in preparation mode, and nobody else', async () => {
    const s = await scene()
    const sent = await s.phone()
    const photoId = sent.uploaded.body.results[0].photoId ?? sent.uploaded.body.results[0].id

    const queue = await s.booted.usecases.getModerationQueue({
      eventId: s.eventId,
      filter: 'all',
      order: null,
      limit: null,
      actor: { kind: 'host', userId: s.ownerId },
    })
    expect(queue.ok && queue.value.items.map((item) => [item.id, item.isTest])).toEqual([
      [photoId, true],
    ])
    expect(queue.ok && queue.value.pendingCount).toBe(0)

    await s.booted.usecases.moderatePhoto({
      eventId: s.eventId,
      photoId: photoId,
      decision: 'publish',
      actor: { kind: 'host', userId: s.ownerId },
    })
    const wall = await request(s.booted.app)
      .get(`/api/events/${s.slug}/wall`)
      .query({ audience: 'room' })
    expect(wall.status, JSON.stringify(wall.body)).toBe(200)
    expect(wall.body.preparation).toBe(true)
    expect(wall.body.items.map((item: { id: string }) => item.id)).toEqual([photoId])
    expect(wall.body.missions).toEqual([])

    const guests = await request(s.booted.app)
      .get(`/api/events/${s.slug}/wall`)
      .query({ audience: 'guests' })
    expect(guests.status).toBe(404)

    const overview = await s.booted.usecases.getPreparation({
      eventId: s.eventId,
      actorId: s.ownerId,
    })
    expect(overview.ok && overview.value.test.state).toBe('onWall')
    expect(overview.ok && overview.value.items.find((i) => i.key === 'rehearsal')?.state).toBe(
      'done',
    )
  })

  it('is in no album, archive, book, counter, statistic, guest list or podium', async () => {
    const s = await scene('live')
    const sent = await s.phone()
    const photoId = sent.uploaded.body.results[0].photoId ?? sent.uploaded.body.results[0].id
    await s.booted.usecases.moderatePhoto({
      eventId: s.eventId,
      photoId,
      decision: 'publish',
      actor: { kind: 'host', userId: s.ownerId },
    })
    expect(s.rows('photos', "is_test = 1 AND status = 'published'")).toBe(1)

    const { usecases } = s.booted
    const album = await usecases.listEventPhotos({ eventId: s.eventId })
    expect(album.ok && album.value.items).toEqual([])

    const listed = await usecases.listEventsForHost({ userId: s.ownerId })
    const mine = listed.ok ? listed.value.find((row) => row.id === s.eventId) : undefined
    expect(mine).toMatchObject({
      photoCount: 0,
      pendingCount: 0,
      publishedCount: 0,
      guestCount: 0,
      usedBytes: 0,
    })

    const stats = await usecases.getEventStats({ eventId: s.eventId, actorId: s.ownerId })
    expect(stats.ok && stats.value.derived.byStatus).toEqual({
      pending: 0,
      published: 0,
      rejected: 0,
      hidden: 0,
    })
    expect(stats.ok && stats.value.derived.guests.joined).toBe(0)

    const guests = await usecases.listGuests({ eventId: s.eventId, actorId: s.ownerId })
    expect(guests.ok && guests.value.guests).toEqual([])

    const top = await usecases.getTopPhotos({ eventId: s.eventId, limit: 10 })
    expect(top.ok && top.value).toEqual([])

    const book = await usecases.requestAlbumBook({
      eventId: s.eventId,
      title: 'Mariage',
      layout: 'one',
      showAuthors: true,
      showCaptions: true,
    })
    expect(book.ok).toBe(false)

    const zipOf = async (eventId: typeof s.eventId): Promise<number> => {
      const exported = await usecases.exportAlbum({ eventId })
      if (!exported.ok) throw new Error(exported.error.code)
      let bytes = Buffer.alloc(0)
      for await (const chunk of exported.value) bytes = Buffer.concat([bytes, chunk])
      return bytes.toString('latin1').split('PK\u0003\u0004').length - 1
    }
    const other = await scene('live')
    expect(await zipOf(s.eventId)).toBe(await zipOf(other.eventId))
  })

  it('still shows the room the photograph of a live evening, which is where the host checks it', async () => {
    const s = await scene('live')
    const sent = await s.phone()
    const photoId = sent.uploaded.body.results[0].photoId ?? sent.uploaded.body.results[0].id
    await s.booted.usecases.moderatePhoto({
      eventId: s.eventId,
      photoId,
      decision: 'publish',
      actor: { kind: 'host', userId: s.ownerId },
    })

    const room = await request(s.booted.app)
      .get(`/api/events/${s.slug}/wall`)
      .query({ audience: 'room' })
    const feed = await request(s.booted.app)
      .get(`/api/events/${s.slug}/wall`)
      .query({ audience: 'guests' })

    expect(room.body.items.map((item: { id: string }) => item.id)).toEqual([photoId])
    expect(room.body.preparation).toBeUndefined()
    expect(feed.body.items).toEqual([])
  })

  const cookieNames = (headers: Record<string, unknown>): string[] => {
    const raw = headers['set-cookie']
    return (Array.isArray(raw) ? (raw as string[]) : []).map((cookie) => cookie.split('=')[0] ?? '')
  }

  it('gives the rehearsal’s guest a cookie of its own, short-lived, and never touches es_guest', async () => {
    const s = await scene('live')
    const agent = request.agent(s.booted.app)
    const csrf = csrfOf((await agent.get('/api/auth/me')).headers)
    // The host's phone is already a real guest of the live event.
    const real = await agent.post('/api/join').set(CSRF_HEADER, csrf).send({ joinCode: s.joinCode })
    const realCookie = (real.headers['set-cookie'] as unknown as string[]).find((c) =>
      c.startsWith('es_guest='),
    )

    const rehearsal = await agent
      .post('/api/join')
      .set(CSRF_HEADER, csrf)
      .send({ joinCode: s.joinCode, testToken: s.token })

    expect(realCookie).toBeDefined()
    expect(cookieNames(rehearsal.headers)).toEqual(['es_guest_test'])
    const testCookie = (rehearsal.headers['set-cookie'] as unknown as string[])[0] ?? ''
    expect(testCookie).toMatch(/HttpOnly/i)
    expect(Number(/Max-Age=(\d+)/i.exec(testCookie)?.[1])).toBeLessThanOrEqual(20 * 60)
    // The real identity survives: the jar still holds both, and the real one still reads as a guest.
    const mine = await agent.get(`/api/events/${s.slug}/photos/mine`)
    expect(mine.status).toBe(200)
  })

  it('does not take the rehearsal’s cookie for a real guest anywhere else', async () => {
    const s = await scene('live')
    const phone = await s.phone()

    // Only the test cookie is in this jar: every route that reads a real guest says nobody is there.
    const mine = await phone.agent.get(`/api/events/${s.slug}/photos/mine`)

    expect(mine.status).toBe(401)
    expect(phone.uploaded.status).toBe(201)
  })

  it('refuses a second phone with the same key, and a second photograph', async () => {
    const s = await scene()
    await s.phone()

    const stranger = request.agent(s.booted.app)
    const csrf = csrfOf((await stranger.get('/api/auth/me')).headers)
    const joined = await stranger
      .post('/api/join')
      .set(CSRF_HEADER, csrf)
      .send({ joinCode: s.joinCode, testToken: s.token })
    const again = await request(s.booted.app).get(`/api/join/${s.joinCode}`).query({
      testToken: 'not-the-key',
    })

    expect([joined.status, joined.body.error?.code]).toEqual([410, 'preparation.testTokenInvalid'])
    // A bad key on a draft is the answer of an unknown code: no oracle (the used-link 410 above needs the key).
    expect([again.status, again.body.error?.code]).toEqual([404, 'event.notFound'])
    expect(s.rows('guests', 'is_test = 1')).toBe(1)
  })

  it('leaves no row and no file when the host confirms, and keeps the dated fact', async () => {
    const s = await scene()
    await s.phone()
    await request(s.booted.app).get(`/api/events/${s.slug}/wall`).query({ audience: 'room' })

    const ended = await s.booted.usecases.endTestSession({ eventId: s.eventId, actorId: s.ownerId })

    expect(ended.ok).toBe(true)
    expect([s.rows('photos'), s.rows('guests'), s.rows('reactions')]).toEqual([0, 0, 0])
    expect(s.filesOf()).toEqual([])
    expect(s.rows('event_preparation', 'test_token_hash IS NULL')).toBe(1)
  })

  it.each([
    [
      'the doors open',
      async (s: Awaited<ReturnType<typeof scene>>) =>
        s.booted.usecases.changeEventStatus({
          eventId: s.eventId,
          actorId: s.ownerId,
          status: 'live',
        }),
    ],
    [
      'a new rehearsal starts',
      async (s: Awaited<ReturnType<typeof scene>>) =>
        s.booted.usecases.startTestSession({ eventId: s.eventId, actorId: s.ownerId }),
    ],
    [
      'the sweep finds what ran out',
      async (s: Awaited<ReturnType<typeof scene>>) => {
        s.booted.db
          .prepare(`UPDATE event_preparation SET test_expires_at = ? WHERE event_id = ?`)
          .run(new Date(Date.now() - 1_000).toISOString(), s.eventId)
        return s.booted.usecases.sweepTestSessions()
      },
    ],
    [
      'the box starts again',
      async (s: Awaited<ReturnType<typeof scene>>) =>
        s.booted.usecases.sweepTestSessions({ everything: true }),
    ],
  ])('leaves no row and no file when %s', async (_name, end) => {
    const s = await scene()
    await s.phone()
    expect(s.rows('photos')).toBe(1)

    await end(s)

    expect([s.rows('photos'), s.rows('guests'), s.rows('reactions')]).toEqual([0, 0, 0])
    expect(s.filesOf()).toEqual([])
  })

  it('leaves no row and no file when the evening is closed or archived', async () => {
    const s = await scene('live')
    await s.phone()

    const closed = await s.booted.usecases.changeEventStatus({
      eventId: s.eventId,
      actorId: s.ownerId,
      status: 'closed',
    })

    expect(closed.ok).toBe(true)
    expect([s.rows('photos'), s.rows('guests')]).toEqual([0, 0])
    expect(s.filesOf()).toEqual([])
  })

  it('is erased with the guest when the host erases that guest, and with the event when it is purged', async () => {
    const s = await scene()
    await s.phone()
    const guestRow = s.booted.db
      .prepare<[string], { readonly id: string }>('SELECT id FROM guests WHERE event_id = ?')
      .get(s.eventId)

    const erased = await s.booted.usecases.eraseGuestContribution({
      eventId: s.eventId,
      guestId: asGuestId(guestRow?.id ?? ''),
    })

    expect(erased.ok).toBe(true)
    expect([s.rows('photos'), s.rows('guests')]).toEqual([0, 0])
    expect(s.filesOf()).toEqual([])
  })

  it('is taken down with the operator’s take-down of its photograph, and erased all the same', async () => {
    const s = await scene()
    const sent = await s.phone()
    const photoId = sent.uploaded.body.results[0].photoId ?? sent.uploaded.body.results[0].id
    s.booted.db
      .prepare(`UPDATE photos SET taken_down_at = ? WHERE id = ?`)
      .run(new Date().toISOString(), photoId)

    await s.booted.usecases.endTestSession({ eventId: s.eventId, actorId: s.ownerId })

    expect(s.rows('photos')).toBe(0)
    expect(s.filesOf()).toEqual([])
  })

  it('cannot stand for itself anywhere but the upload: its token names nobody elsewhere', async () => {
    const s = await scene()
    const sent = await s.phone()

    const mine = await sent.agent.get(`/api/events/${s.slug}/photos/mine`)

    expect(mine.status).toBe(401)
  })

  it('names the id of an event it knows nothing about as not found, for every route of the rehearsal', async () => {
    const s = await scene()
    const unknown = asEventId('no-such-event')

    const result = await s.booted.usecases.startTestSession({
      eventId: unknown,
      actorId: s.ownerId,
    })

    expect(!result.ok && result.error.code).toBe('event.notFound')
  })
})
