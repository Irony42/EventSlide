import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  AT,
  aClient,
  aGuest,
  aPhoto,
  aUser,
  anEvent,
  atPlus,
} from '../../application/testing/builders'
import type { SiteWorld } from '../../application/testing/fakeSiteOverview'
import { CLIENT_LOCALES } from '../../domain/clients/clientLocale'
import { asClientId, asEventId } from '../../domain/shared/ids'
import { RHYTHM_MAX_POINTS, rhythmWindow } from '../../domain/site/clientStats'
import { SqliteEventStatsRepository } from './sqliteEventStatsRepository'
import { pathsOfKind, shapeViolations } from '../../domain/site/overviewShape'
import { SITE_CLIENT_STATS_SHAPE } from '../../domain/site/clientStats'
import { closeDatabase, type Db } from './connection'
import { SITE_CLIENT_STATS_PAGE_SQL, SqliteSiteClientStats } from './sqliteSiteClientStats'
import { migratedDb, revealDatabase, sqliteWorld } from './testing/sqliteSiteWorld'

/**
 * Ring 3. The client figures over a migrated database written through the product's repositories,
 * with a near miss planted beside everything a figure must count, and content planted everywhere a
 * guest or a host writes, swept out of the answer.
 */

const CLIENT = 'client-1'
const OTHER = 'client-2'
const PLANT = {
  eventName: 'Mariage de Zéphyrine Plantée',
  slug: 'mariage-plante-q7',
  caption: 'Légende plantée 7QZ2KM',
  guest: 'Kowalczyk-Plant',
  inviteTitle: 'Invitation plantée ZT4W9P',
  inviteMessage: 'Message planté 8H2K5R',
} as const

describe('SqliteSiteClientStats', () => {
  let db: Db
  let world: SiteWorld
  let reader: SqliteSiteClientStats
  let seq = 0

  beforeEach(async () => {
    db = migratedDb()
    world = sqliteWorld(db)
    reader = new SqliteSiteClientStats(db)
    seq = 0
    await world.addAccount(aUser({ id: 'host-1', email: 'host@example.test' }))
    await world.addClient(aClient({ id: CLIENT, name: 'Famille' }))
    await world.addClient(aClient({ id: OTHER, name: 'Autre' }))
  })

  afterEach(() => closeDatabase(db))

  const next = (prefix: string): string => `${prefix}-${(seq += 1)}`

  const joinCodeOf = (): string =>
    `KQ${'ABCDEFGHJK'.charAt(seq % 10)}${'MNPQRSTUVW'.charAt(Math.floor(seq / 10) % 10)}7${'XYZ'.charAt((seq += 1) % 3)}`

  const event = async (id: string, clientId = CLIENT, createdAt = AT): Promise<string> => {
    await world.addEvent(
      anEvent({
        id,
        ownerId: 'host-1',
        clientId,
        createdAt,
        name: PLANT.eventName,
        slug: `${PLANT.slug}-${id}`,
        joinCode: joinCodeOf(),
      }),
    )
    return id
  }

  const guest = async (eventId: string, options: { telegram?: boolean; test?: boolean } = {}) => {
    const id = next('guest')
    await world.addGuest(
      aGuest({ id, eventId, displayName: PLANT.guest, isTest: options.test === true }),
    )
    if (options.telegram === true) {
      db.prepare(`UPDATE guests SET channel = 'telegram', channel_sender_key = ? WHERE id = ?`).run(
        next('key'),
        id,
      )
    }
    return id
  }

  const photo = async (
    eventId: string,
    options: {
      author?: { kind: 'guest' | 'host'; id: string }
      at?: Date
      clipMs?: number
      test?: boolean
      takenDown?: boolean
    } = {},
  ): Promise<string> => {
    const id = next('photo')
    await world.addPhoto(
      aPhoto({
        id,
        eventId,
        status: 'published',
        caption: PLANT.caption,
        author: options.author ?? { kind: 'host', id: 'host-1' },
        createdAt: options.at ?? AT,
        ...(options.clipMs === undefined ? {} : { clip: { durationMs: options.clipMs } }),
        ...(options.test === true ? { isTest: true } : {}),
      }),
    )
    if (options.takenDown === true) {
      db.prepare(`UPDATE photos SET taken_down_at = ? WHERE id = ?`).run(AT.toISOString(), id)
    }
    return id
  }

  const react = (eventId: string, photoId: string, guestId: string, kind = 'love'): void => {
    db.prepare(
      `INSERT INTO reactions (id, event_id, photo_id, guest_id, kind, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(next('reaction'), eventId, photoId, guestId, kind, AT.toISOString())
  }

  const counter = (eventId: string, metric: string, value: number): void => {
    db.prepare(
      `INSERT INTO event_stats_counters (event_id, metric, day, value) VALUES (?, ?, '2026-12-17', ?)`,
    ).run(eventId, metric, value)
  }

  const invite = (eventId: string, language: string): void => {
    db.prepare(
      `INSERT INTO guest_invites (event_id, token, title, message, language, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(eventId, next('tok'), PLANT.inviteTitle, PLANT.inviteMessage, language, AT.toISOString())
  }

  const read = async (clientId = CLIENT, limit = 50, after?: string) => {
    const stats = await reader.read(asClientId(clientId), {
      limit,
      ...(after === undefined ? {} : { after: asEventId(after) }),
    })
    if (stats === null) throw new Error('no such client')
    return stats
  }

  it('is null for a client that does not exist, and zeros for one with no event', async () => {
    expect(await reader.read(asClientId('nobody'), { limit: 5 })).toBeNull()

    const stats = await read()

    expect(stats.events).toEqual([])
    expect(stats.totals).toMatchObject({ photos: 0, clips: 0, guests: 0, guestLocales: null })
  })

  it('counts photographs with the host’s, clips with their length, and leaves out the rehearsal and the taken down', async () => {
    const e = await event('ev-1')
    const g = await guest(e)
    await photo(e, { author: { kind: 'guest', id: g } })
    await photo(e) // the host's
    await photo(e, { clipMs: 8_000, author: { kind: 'guest', id: g } })
    await photo(e, { clipMs: 5_000, author: { kind: 'guest', id: g } })
    await photo(e, { clipMs: 3_000 }) // the host's clip
    await photo(e, { author: { kind: 'guest', id: g }, test: true })
    await photo(e, { author: { kind: 'guest', id: g }, takenDown: true })

    const { totals, events } = await read()

    expect(totals).toMatchObject({
      photos: 2,
      hostPhotos: 1,
      clips: 3,
      hostClips: 1,
      clipDurationMs: 16_000,
    })
    expect(events[0]).toMatchObject({ clips: 3 })
  })

  it('counts the guests who came, Telegram ones apart, and not an RSVP’s or the rehearsal’s', async () => {
    const e = await event('ev-1')
    await guest(e)
    await guest(e, { telegram: true })
    await guest(e, { test: true })
    const rsvp = next('guest')
    await world.addGuest(aGuest({ id: rsvp, eventId: e, viaRsvp: true }))

    const { totals, events } = await read()

    expect(totals).toMatchObject({ guests: 2, telegramGuests: 1 })
    expect(events[0]).toMatchObject({ guests: 2 })
  })

  it('counts senders once however many they sent, and reactions through a photograph that still counts', async () => {
    const e = await event('ev-1')
    const g1 = await guest(e)
    const g2 = await guest(e)
    const p1 = await photo(e, { author: { kind: 'guest', id: g1 } })
    await photo(e, { author: { kind: 'guest', id: g1 } })
    const gone = await photo(e, { author: { kind: 'guest', id: g2 }, takenDown: true })
    react(e, p1, g1)
    react(e, p1, g2)
    react(e, p1, g2, 'wow')
    react(e, gone, g1)

    const { totals, events } = await read()

    expect(totals).toMatchObject({ senders: 1, reactions: 3 })
    expect(events[0]).toMatchObject({ senders: 1, reactions: 3 })
  })

  it('counts as senders only the guests who came, so the share of senders cannot pass the guests', async () => {
    const e = await event('ev-1')
    const g = await guest(e)
    const rsvp = next('guest')
    await world.addGuest(aGuest({ id: rsvp, eventId: e, viaRsvp: true }))
    await photo(e, { author: { kind: 'guest', id: g } })
    await photo(e, { author: { kind: 'guest', id: rsvp } })

    const { totals, events } = await read()

    expect(totals).toMatchObject({ guests: 1, senders: 1 })
    expect(events[0]).toMatchObject({ guests: 1, senders: 1 })
  })

  it('reads another client’s evenings in no figure', async () => {
    const mine = await event('ev-1')
    const theirs = await event('ev-2', OTHER)
    const g = await guest(theirs)
    await photo(theirs, { author: { kind: 'guest', id: g } })
    await photo(mine)
    counter(theirs, 'guestLocale:fr', 9)

    const { totals, events } = await read()

    expect(totals).toMatchObject({ photos: 1, guests: 0, guestLocales: null })
    expect(events.map((x) => x.eventId)).toEqual(['ev-1'])
  })

  it('gives the peak per minute and the rhythm per quarter hour', async () => {
    const e = await event('ev-1')
    const at = (minutes: number) => new Date(AT.getTime() + minutes * 60_000)
    await photo(e, { at: at(1) })
    await photo(e, { at: at(1) })
    await photo(e, { at: at(1) })
    await photo(e, { at: at(2) })
    await photo(e, { at: at(40) })
    // Inside the peak minute, and in no figure: the rehearsal's photograph and a taken-down one.
    await photo(e, { at: at(1), test: true })
    await photo(e, { at: at(1), takenDown: true })
    await photo(e, { at: at(1), test: true })
    // Another evening of the same page, so the grouped statements cannot mix the two.
    const other = await event('ev-2', CLIENT, atPlus(5_000))
    for (let i = 0; i < 7; i += 1) await photo(other, { at: at(300) })
    await photo(e, { at: at(300) }) // the same minute as the other evening's seven

    const events = (await read()).events
    const stats = events.find((x) => x.eventId === e)

    expect(stats?.peakPerMinute).toBe(3)
    expect(events.find((x) => x.eventId === other)?.peakPerMinute).toBe(7)
    expect(stats?.rhythm.reduce((a, b) => a + b, 0)).toBe(6)
    expect(stats?.rhythm.length).toBeGreaterThanOrEqual(3)
    expect(stats?.rhythmStart).toBeInstanceOf(Date)
  })

  it('draws the rhythm of the host statistics page’s own quarter-hour query', async () => {
    const e = await event('ev-1')
    for (const minutes of [0, 7, 16, 16, 44, 200]) {
      await photo(e, { at: new Date(AT.getTime() + minutes * 60_000) })
    }

    const derived = await new SqliteEventStatsRepository(db).readDerived(asEventId(e))
    const [stats] = (await read()).events

    const expected = rhythmWindow(derived.byQuarter)
    expect(stats?.rhythm).toEqual(expected.counts)
    expect(stats?.rhythmStart).toEqual(expected.start)
  })

  it('is empty for an evening with no send, and bounded for a very long one', async () => {
    const quiet = await event('ev-quiet', CLIENT, atPlus(1_000))
    const long = await event('ev-long', CLIENT, atPlus(2_000))
    await photo(long, { at: AT })
    await photo(long, { at: atPlus((RHYTHM_MAX_POINTS - 1) * 15 * 60_000) })
    await photo(long, { at: atPlus(40 * 24 * 3_600_000) })

    const events = (await read()).events
    const q = events.find((x) => x.eventId === quiet)
    const l = events.find((x) => x.eventId === long)

    expect(q).toMatchObject({ peakPerMinute: 0, rhythm: [], rhythmStart: null })
    // The window is cut around the peak (the first quarter, on a tie) and the stray one, forty
    // days on, is outside it; the ends of what is left are busy.
    expect(l?.rhythm).toHaveLength(RHYTHM_MAX_POINTS)
  })

  it('reports the invitation language, or null when there is no invitation', async () => {
    const a = await event('ev-a', CLIENT, atPlus(1_000))
    await event('ev-b', CLIENT, atPlus(2_000))
    invite(a, 'pt')

    const events = (await read()).events

    expect(events.find((x) => x.eventId === 'ev-a')?.invitationLanguage).toBe('pt')
    expect(events.find((x) => x.eventId === 'ev-b')?.invitationLanguage).toBeNull()
  })

  it('sums the guest language counters over the events, and is null until one exists', async () => {
    const a = await event('ev-a')
    const b = await event('ev-b')
    counter(a, 'guestLocale:fr', 3)
    counter(b, 'guestLocale:fr', 4)
    counter(b, 'guestLocale:en', 2)
    counter(b, 'galleryViews', 50)

    const { totals } = await read()

    expect(totals.guestLocales).toEqual({ fr: 7, en: 2, de: 0, es: 0, it: 0, nl: 0, pt: 0 })
  })

  it('pages the events like /events does: newest first, a cursor, another client’s cursor is empty', async () => {
    await event('ev-1', CLIENT, atPlus(1_000))
    await event('ev-2', CLIENT, atPlus(2_000))
    await event('ev-3', CLIENT, atPlus(3_000))
    await event('ev-x', OTHER, atPlus(4_000))
    await event('ev-y', OTHER, atPlus(500))

    const first = await read(CLIENT, 2)
    const second = await read(CLIENT, 2, 'ev-2')
    const foreign = await read(CLIENT, 2, 'ev-x')

    expect(first.events.map((x) => x.eventId)).toEqual(['ev-3', 'ev-2'])
    expect(second.events.map((x) => x.eventId)).toEqual(['ev-1'])
    expect(foreign.events).toEqual([])
  })

  it('refuses a limit that SQLite would read as no limit', async () => {
    await expect(reader.read(asClientId(CLIENT), { limit: 0 })).rejects.toThrow(RangeError)
  })

  it.each(Object.entries(SITE_CLIENT_STATS_PAGE_SQL))(
    'reads the %s of a page through an index on the event, never a scan of the table',
    (_name, sql) => {
      const plan = db
        .prepare<{ ids: string }, { detail: string }>(`EXPLAIN QUERY PLAN ${sql}`)
        .all({ ids: JSON.stringify(['ev-1']) })
        .map((row) => row.detail)

      expect(
        plan.filter((line) => /SCAN (photos|guests|reactions|guest_invites)\b/.test(line)),
      ).toEqual([])
    },
  )

  it('answers in the declared shape, with no free text field and none of the planted content', async () => {
    const e = await event('ev-1')
    invite(e, 'fr')
    const g = await guest(e, { telegram: true })
    const p = await photo(e, { author: { kind: 'guest', id: g } })
    react(e, p, g)
    counter(e, 'guestLocale:fr', 1)

    const stats = await read()
    const text = JSON.stringify(stats)

    expect(pathsOfKind(SITE_CLIENT_STATS_SHAPE, 'label')).toEqual([])
    expect(shapeViolations(SITE_CLIENT_STATS_SHAPE, stats)).toEqual([])
    for (const planted of Object.values(PLANT)) {
      expect(revealDatabase(db)).toContain(planted)
      expect(text).not.toContain(planted)
    }
    expect(CLIENT_LOCALES).toContain('fr')
  })
})
