import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  AT,
  aClient,
  aGuest,
  aPhoto,
  aShareLink,
  aUser,
  anEvent,
  atPlus,
} from '../../application/testing/builders'
import { MS_PER_DAY } from '../../domain/shared/time'
import { asClientId, asEventId, asPhotoId, asUserId } from '../../domain/shared/ids'
import { SITE_STATS_RAW_SHAPE } from '../../domain/site/instanceStats'
import { pathsOfKind, shapeViolations } from '../../domain/site/overviewShape'
import { closeDatabase, type Db } from './connection'
import { SITE_STATS_SQL, SqliteSiteStatsReader } from './sqliteSiteStatsReader'
import { SqlitePhotoRepository } from './sqlitePhotoRepository'
import { SqliteShareLinkRepository } from './sqliteShareLinkRepository'
import { migratedDb, revealDatabase, sqliteWorld } from './testing/sqliteSiteWorld'

/**
 * Ring 3. The instance statistics' SQL over a real, migrated database, written through the
 * product's repositories. A world with an evening of each kind, the operator's own evening and
 * the near misses (the rehearsal, a take-down, a reply that is not an arrival, a day out of the
 * window), and **content planted everywhere a person types**: none of it may come out.
 */

const NOW = atPlus(100 * MS_PER_DAY)
const WINDOW = { since: atPlus(70 * MS_PER_DAY), until: NOW }
const PREVIOUS = { since: atPlus(40 * MS_PER_DAY), until: WINDOW.since }
const IN = atPlus(90 * MS_PER_DAY)
const BEFORE = atPlus(50 * MS_PER_DAY)
const OLD = AT
const CANARIES = [
  'CANARY-EVENT-NAME',
  'canary-slug',
  'CANARY-CAPTION',
  'CANARY-GUEST',
  'CANARY-CLIENT',
  'canary-owner@example.test',
]

describe('SqliteSiteStatsReader', () => {
  let db: Db
  let reader: SqliteSiteStatsReader

  const read = (previous = true) =>
    reader.read({
      window: WINDOW,
      previousWindow: previous ? PREVIOUS : null,
      finishedMinPhotos: 3,
    })

  beforeEach(async () => {
    db = migratedDb()
    reader = new SqliteSiteStatsReader(db)
    const world = sqliteWorld(db)
    const photos = new SqlitePhotoRepository(db)

    await world.addAccount(aUser({ id: 'op', email: 'op@example.test', siteRole: 'operator' }))
    await world.addAccount(
      aUser({
        id: 'own',
        email: 'canary-owner@example.test',
        displayName: 'CANARY-GUEST',
        createdAt: IN,
        lastLoginAt: IN,
      }),
    )
    await world.addClient(aClient({ id: 'c-op', name: 'CANARY-CLIENT op', createdAt: IN }))
    await world.addClient(aClient({ id: 'c-own', name: 'CANARY-CLIENT own', createdAt: IN }))
    await world.addClientMember({
      clientId: asClientId('c-op'),
      userId: asUserId('op'),
      role: 'owner',
      grantedAt: IN,
    })
    await world.addClientMember({
      clientId: asClientId('c-own'),
      userId: asUserId('own'),
      role: 'owner',
      grantedAt: IN,
    })
    db.prepare("UPDATE clients SET mail_locale = 'de' WHERE id = 'c-own'").run()

    // The operator's own evening: in no figure.
    await world.addEvent(
      anEvent({ id: 'e-op', ownerId: 'op', slug: 'op', joinCode: 'OP0000', createdAt: IN }),
    )
    await world.addGuest(aGuest({ id: 'g-op', eventId: 'e-op', joinedAt: IN }))
    await world.addPhoto(
      aPhoto({ id: 'p-op', eventId: 'e-op', author: { kind: 'guest', id: 'g-op' }, createdAt: IN }),
    )

    await world.addEvent(
      anEvent({
        id: 'e1',
        ownerId: 'own',
        clientId: 'c-own',
        name: 'Mariage CANARY-EVENT-NAME',
        slug: 'canary-slug',
        joinCode: 'AB2CD3',
        createdAt: IN,
        settings: { moderation: 'auto' },
        quotaBytes: 5_000,
      }),
    )
    await world.addGuest(
      aGuest({ id: 'g1', eventId: 'e1', displayName: 'Léa CANARY-GUEST', joinedAt: IN }),
    )
    await world.addGuest(aGuest({ id: 'g2', eventId: 'e1', joinedAt: IN }))
    await world.addGuest(aGuest({ id: 'g3', eventId: 'e1', joinedAt: IN, viaRsvp: true }))
    await world.addGuest(aGuest({ id: 'g4', eventId: 'e1', joinedAt: IN, isTest: true }))
    await world.addGuest(aGuest({ id: 'g5', eventId: 'e1', joinedAt: OLD }))
    db.prepare(
      "UPDATE guests SET channel = 'telegram', channel_sender_key = 'k' WHERE id = 'g2'",
    ).run()

    const media = async (id: string, over: Parameters<typeof aPhoto>[0] = {}): Promise<void> =>
      world.addPhoto(
        aPhoto({
          id,
          eventId: 'e1',
          author: { kind: 'guest', id: 'g1' },
          caption: 'CANARY-CAPTION',
          byteSize: 1_000,
          status: 'published',
          createdAt: IN,
          ...over,
        }),
      )
    await media('p1')
    await media('p2')
    await media('p3', { createdAt: new Date(IN.getTime() + 20_000) })
    await media('p4', { author: { kind: 'guest', id: 'g2' }, status: 'pending' })
    await media('c1', { clip: { durationMs: 6_000 }, byteSize: 9_000 })
    await media('h1', { author: { kind: 'host', id: 'own' } })
    await media('t1', { isTest: true })
    await media('d1', { status: 'rejected' })
    await media('old', { createdAt: BEFORE })
    await photos.setTakenDown(asEventId('e1'), asPhotoId('d1'), IN)
    db.prepare("UPDATE photos SET highlighted_at = ? WHERE id = 'p1'").run(IN.toISOString())
    for (const [id, kind] of [
      ['r1', 'love'],
      ['r2', 'love'],
      ['r3', 'wow'],
    ] as const) {
      db.prepare(
        "INSERT INTO reactions (id, event_id, photo_id, guest_id, kind, created_at) VALUES (?, 'e1', 'p1', ?, ?, ?)",
      ).run(id, id === 'r3' ? 'g2' : id === 'r2' ? 'g2' : 'g1', kind, IN.toISOString())
    }
    // On a taken-down photograph: not counted.
    db.prepare(
      "INSERT INTO reactions (id, event_id, photo_id, guest_id, kind, created_at) VALUES ('r4', 'e1', 'd1', 'g1', 'clap', ?)",
    ).run(IN.toISOString())

    const bump = (event: string, metric: string, day: string, value: number): void => {
      db.prepare(
        'INSERT INTO event_stats_counters (event_id, metric, day, value) VALUES (?, ?, ?, ?)',
      ).run(event, metric, day, value)
    }
    const inDay = IN.toISOString().slice(0, 10)
    bump('e1', 'uploadBusy', inDay, 4)
    bump('e1', 'uploadBusy', OLD.toISOString().slice(0, 10), 100)
    bump('e1', 'uploadTooLarge', inDay, 1)
    bump('e1', 'uploadQuotaReached', inDay, 2)
    bump('e1', 'guestLocale:fr', inDay, 5)
    bump('e1', 'guestLocale:pt', inDay, 1)
    bump('e1', 'galleryViews', inDay, 9)
    bump('e-op', 'uploadBusy', inDay, 1000)

    await new SqliteShareLinkRepository(db).replaceCurrent(
      aShareLink({ id: 'l1', eventId: 'e1', createdBy: 'own', createdAt: IN, lifetimeDays: 30 }),
      IN,
    )
  })

  afterEach(() => {
    closeDatabase(db)
  })

  it('counts what the window holds, and leaves out the operator, the rehearsal and the take-down', async () => {
    const raw = await read()

    // p1 p2 p3 p4 h1 count as photographs, c1 as a clip; t1, d1 and old are not in.
    expect(raw.totals).toMatchObject({
      photos: 5,
      clips: 1,
      clipMs: 6_000,
      photoBytes: 5_000,
      clipBytes: 9_000,
      senders: 2,
      highlighted: 1,
      guestsArrived: 2,
      guestsChannel: 1,
      reactions: 3,
      eventsHeld: 1,
    })
    expect(raw.previous).toMatchObject({ photos: 1, clips: 0, guestsArrived: 0, eventsHeld: 0 })
    expect(raw.fate).toEqual({ published: 5, pending: 1, rejected: 0, hidden: 0, takenDown: 1 })
    expect(raw.origin).toEqual({ app: 4, channel: 1, host: 1 })
    expect(raw.events).toEqual([{ guestPhotos: 5, guests: 3, bytes: 14_000 }])
    expect(raw.moderation).toEqual({ manual: 0, auto: 1 })
    expect(raw.evenings.reactionsByKind).toMatchObject({ love: 2, wow: 1, clap: 0 })
  })

  it('has no previous figures for all time', async () => {
    expect((await read(false)).previous).toBeNull()
  })

  it('finds the busiest minute and the media by UTC hour', async () => {
    const raw = await read()

    expect(raw.peak.perMinute).toBe(6)
    expect(raw.peak.at).toEqual(new Date(`${IN.toISOString().slice(0, 16)}:00.000Z`))
    expect(raw.hourly).toHaveLength(1)
    expect(raw.hourly[0]).toMatchObject({ photos: 5, clips: 1 })
  })

  it('sums the counters of the window only, the operator’s events apart', async () => {
    const raw = await read()

    expect(raw.refusals).toEqual({ busy: 4, tooLarge: 1, quotaReached: 2 })
    expect(raw.albums.linkOpens).toBe(9)
    expect(raw.languages.guests).toEqual({ fr: 5, en: 0, de: 0, es: 0, it: 0, nl: 0, pt: 1 })
    expect(raw.languages.hosts).toMatchObject({ de: 1, fr: 0 })
    expect(raw.albums.activeShareLinks).toBe(1)
    expect(raw.accounts).toMatchObject({
      clients: 1,
      accounts: 1,
      accountsSeen: 1,
      events: 1,
      eventsLive: 1,
      promisedBytes: 5_000,
    })
  })

  it('cuts the counters at whole UTC days: the day a window starts in part-way is left out', async () => {
    const bump = (day: string, value: number): void => {
      db.prepare(
        "INSERT INTO event_stats_counters (event_id, metric, day, value) VALUES ('e1', 'uploadBusy', ?, ?)",
      ).run(day, value)
    }
    db.prepare("DELETE FROM event_stats_counters WHERE metric = 'uploadBusy'").run()
    bump('2031-03-09', 1000)
    bump('2031-03-10', 1)
    bump('2031-03-11', 10)
    bump('2031-03-12', 100)
    const busy = async (since: string, until: string): Promise<number> =>
      (
        await new SqliteSiteStatsReader(db).read({
          window: { since: new Date(since), until: new Date(until) },
          previousWindow: null,
          finishedMinPhotos: 3,
        })
      ).refusals.busy

    // Starts at noon on the 9th: the 9th is only half in. Ends at noon on the 12th: the 12th has passed.
    expect(await busy('2031-03-09T12:00:00.000Z', '2031-03-12T12:00:00.000Z')).toBe(111)
    // Starts at midnight: that day is whole. Ends at midnight: the day that begins there is not in.
    expect(await busy('2031-03-10T00:00:00.000Z', '2031-03-12T00:00:00.000Z')).toBe(11)
  })

  it('says the guests’ languages are not counted yet while no arrival was counted', async () => {
    db.prepare("DELETE FROM event_stats_counters WHERE metric LIKE 'guestLocale:%'").run()

    expect((await read()).languages.guests).toBeNull()
  })

  it('answers in the declared shape and lets nothing a person typed out', async () => {
    const raw = await read()
    const answer = JSON.stringify(raw)
    const world = revealDatabase(db)

    expect(shapeViolations(SITE_STATS_RAW_SHAPE, raw)).toEqual([])
    expect(pathsOfKind(SITE_STATS_RAW_SHAPE, 'label')).toEqual([])
    for (const canary of CANARIES) {
      expect(world, `${canary} is planted`).toContain(canary)
      expect(answer, `${canary} came out`).not.toContain(canary)
    }
    expect(answer).not.toMatch(/"(id|slug|name|caption|email)"/)
  })

  it('reads nothing but counts on an empty box', async () => {
    closeDatabase(db)
    db = migratedDb()
    const empty = await new SqliteSiteStatsReader(db).read({
      window: WINDOW,
      previousWindow: PREVIOUS,
      finishedMinPhotos: 3,
    })

    expect(shapeViolations(SITE_STATS_RAW_SHAPE, empty)).toEqual([])
    expect(empty.peak).toEqual({ perMinute: 0, at: null })
    expect(empty.events).toEqual([])
    expect(empty.languages.guests).toBeNull()
  })

  it('refuses a threshold that is not a positive integer', async () => {
    await expect(
      reader.read({ window: WINDOW, previousWindow: null, finishedMinPhotos: 0 }),
    ).rejects.toThrow(RangeError)
  })

  it('reaches every big table through an index, never by scanning it', () => {
    const params = {
      since: WINDOW.since?.toISOString() ?? null,
      until: WINDOW.until.toISOString(),
      finishedMinPhotos: 3,
      sinceDay: '2026-01-01',
      untilDay: '2027-01-01',
    }
    const big =
      /^SCAN (p|r|g|b|k|s|i|a|h|w|v)\b|^SCAN (photos|reactions|guests|event_stats_counters|guestbook_entries|guest_rsvps|guest_households|event_announcements|share_links|guest_invites)\b/
    for (const [name, sql] of Object.entries(SITE_STATS_SQL)) {
      const names = [...sql.matchAll(/[:](\w+)/g)].map((m) => m[1] ?? '')
      const used = Object.fromEntries(
        names.map((key) => [key, (params as Record<string, unknown>)[key] ?? null]),
      )
      const plan = db
        .prepare<Record<string, unknown>, { detail: string }>(`EXPLAIN QUERY PLAN ${sql}`)
        .all(used)
        .map((row) => row.detail)
      const scans = plan.filter((detail) => big.test(detail))
      expect(scans, `${name}: ${plan.join(' | ')}`).toEqual([])
    }
  })
})
