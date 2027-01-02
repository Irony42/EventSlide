import { beforeEach, describe, expect, it } from 'vitest'
import type { BoxFacts } from '../../../domain/site/diagnostic'
import { shapeViolations } from '../../../domain/site/overviewShape'
import { asClientId, asEventId } from '../../../domain/shared/ids'
import { createHistoryBuffer, QUARTER_MS } from '../../../domain/site/serverHistory'
import { SERVER_STATUS_SHAPE, type ServerStatus } from '../../../domain/site/serverStatus'
import { FakeClock } from '../../testing/fakeClock'
import { FakeMailBudget } from '../../testing/fakeMailBudget'
import {
  aLiveLoad,
  aServerReading,
  FakeHttpMetrics,
  FakeLiveLoad,
  FakeServerFacts,
  FakeServerProbe,
  FakeSiteMetricsDaily,
  FakeWallOwners,
  GB,
  someServerFacts,
} from '../../testing/fakeServerMonitor'
import { makeGetServerStatus, type GetServerStatus } from './getServerStatus'

const FACTS: BoxFacts = {
  ffmpeg: true,
  voiceEnabled: true,
  voiceAvailable: true,
  publicUrlHttps: true,
  microphoneAllowed: true,
  vapid: true,
  smtp: false,
  telegram: true,
}

describe('getServerStatus', () => {
  let clock: FakeClock
  let probe: FakeServerProbe
  let http: FakeHttpMetrics
  let load: FakeLiveLoad
  let facts: FakeServerFacts
  let owners: FakeWallOwners
  let daily: FakeSiteMetricsDaily
  let mail: FakeMailBudget
  let history: ReturnType<typeof createHistoryBuffer>
  let signupAllows: boolean
  let run: GetServerStatus

  const status = async (requestSecure = true): Promise<ServerStatus> => {
    const result = await run({ requestSecure })
    if (!result.ok) throw new Error('expected a status')
    return result.value
  }

  beforeEach(() => {
    clock = new FakeClock(new Date('2026-12-17T10:07:00.000Z'))
    probe = new FakeServerProbe()
    http = new FakeHttpMetrics(() => clock.now().getTime())
    load = new FakeLiveLoad()
    facts = new FakeServerFacts()
    owners = new FakeWallOwners()
    daily = new FakeSiteMetricsDaily()
    mail = new FakeMailBudget(100)
    history = createHistoryBuffer()
    signupAllows = true
    run = makeGetServerStatus({
      probe,
      http,
      load,
      facts,
      wallOwners: owners,
      history,
      daily,
      mailBudget: mail,
      boxFacts: { read: () => FACTS },
      signupGuard: async () => signupAllows,
      clock,
      appVersion: '3.26.0',
      minFreeDiskBytes: 2 * GB,
      signupRequiredBytes: 22 * GB,
      mailDailyCap: 100,
    })
  })

  it('answers in the declared closed shape, whatever it reads', async () => {
    http.record(500, 30)
    await mail.count('2026-12-17', 4)
    history.push({ at: clock.now().getTime() - 60_000, memoryBytes: 5, load1x100: 6, loopP99Ms: 7 })
    for (let i = 0; i < 8; i += 1) {
      await daily.record(
        { day: `2026-12-0${i + 1}`, usedBytes: 10 * GB + i * GB, freeBytes: 50 * GB },
        clock.now(),
      )
    }

    expect(shapeViolations(SERVER_STATUS_SHAPE, await status())).toEqual([])
  })

  it('says ok for a calm box, and names the identity the build and the runtime give', async () => {
    const result = await status()
    expect(result.health).toBe('ok')
    expect(result.identity).toEqual({
      appVersion: '3.26.0',
      nodeVersion: 'v22.11.0',
      appStartedAt: new Date('2026-12-17T09:07:00.000Z'),
      machineUptimeSeconds: 86_400,
      cores: 4,
    })
  })

  it('raises an alert when the photographs disk is under the floor', async () => {
    probe.reading = aServerReading({ media: { freeBytes: GB, totalBytes: 100 * GB } })
    expect((await status()).health).toBe('alert')
  })

  it('watches a server error of the last hour', async () => {
    http.record(503, 12)
    const result = await status()
    expect(result.health).toBe('watch')
    expect(result.http).toMatchObject({ serverErrors24h: 1, lastServerErrorAt: clock.now() })
  })

  it('reports an unreadable disk as null, not as an error', async () => {
    probe.reading = aServerReading({ media: null, database: null, temp: null, databaseFiles: null })
    const result = await status()
    expect(result.disk).toEqual({ media: null, database: null })
    expect(result.temp).toBeNull()
    expect(result.database).toBeNull()
  })

  it('carries the gates, the clip queue and the services as read', async () => {
    load.load = aLiveLoad({ photoProcessing: { running: 2, limit: 2, waiting: 5 } })
    facts.facts = someServerFacts({ liveEvents: 9, telegramLate: 3 })
    await mail.count('2026-12-17', 12)
    await mail.count('2026-12-16', 99)
    const result = await status()
    expect(result.now.photoProcessing).toEqual({ running: 2, limit: 2, waiting: 5 })
    expect(result.now.liveEvents).toBe(9)
    expect(result.now.clips.queued).toBe(2)
    expect(result.services).toMatchObject({
      mailsToday: 12,
      mailDailyCap: 100,
      telegramLate: 3,
      pushSubscriptions: 7,
    })
    expect(result.services.checks.find((check) => check.id === 'mail')?.state).toBe('missing')
    expect(result.services.checks.find((check) => check.id === 'https')?.state).toBe('ok')
  })

  describe('the open walls', () => {
    const GALA = asEventId('event-gala')
    const PARTY = asEventId('event-party')
    const WEDDING = asEventId('event-wedding')
    const startsAt = new Date('2026-12-17T18:00:00.000Z')
    const client = { id: asClientId('client-1'), name: 'Camille et Sacha' }

    const open = (...walls: readonly (readonly [typeof GALA, number])[]): void => {
      load.load = aLiveLoad({
        streams: {
          open: 9,
          wallScreens: walls.reduce((sum, [, screens]) => sum + screens, 0),
          walls: walls.map(([eventId, screens]) => ({ eventId, screens })),
        },
      })
    }

    it('names the client, the date and the screens of each, in the declared shape', async () => {
      open([WEDDING, 2])
      owners.owners.set(WEDDING, { client, startsAt })
      const result = await status()
      expect(result.now.streams).toEqual({ open: 9, wallScreens: 2 })
      expect(result.now.walls).toEqual([
        {
          eventId: WEDDING,
          clientId: client.id,
          clientName: client.name,
          startsAt,
          screens: 2,
        },
      ])
      expect(shapeViolations(SERVER_STATUS_SHAPE, result)).toEqual([])
    })

    it('lists the most screens first, and equal counts in one steady order', async () => {
      open([WEDDING, 1], [PARTY, 3], [GALA, 1])
      expect((await status()).now.walls.map((wall) => wall.eventId)).toEqual([PARTY, GALA, WEDDING])
    })

    it('keeps the line of an event without a client, and of one erased since, so the lines add up', async () => {
      open([GALA, 1], [WEDDING, 1])
      owners.owners.set(GALA, { client: null, startsAt })
      const { walls, streams } = (await status()).now
      expect(walls).toEqual([
        { eventId: GALA, clientId: null, clientName: null, startsAt, screens: 1 },
        { eventId: WEDDING, clientId: null, clientName: null, startsAt: null, screens: 1 },
      ])
      expect(walls.reduce((sum, wall) => sum + wall.screens, 0)).toBe(streams.wallScreens)
    })
  })

  it('hands the request security to the HTTPS pill', async () => {
    const result = await status(false)
    expect(result.services.checks.find((check) => check.id === 'https')?.state).toBe('missing')
  })

  it('says what the signups guard wants and whether it lets one more account in', async () => {
    signupAllows = false
    expect((await status()).signupReserve).toEqual({ requiredBytes: 22 * GB, allows: false })
  })

  it('returns the last day of the ring by quarter of an hour', async () => {
    const now = clock.now().getTime()
    history.push({ at: now - 3 * QUARTER_MS, memoryBytes: 100, load1x100: 10, loopP99Ms: 1 })
    history.push({ at: now - 2 * QUARTER_MS, memoryBytes: 200, load1x100: 20, loopP99Ms: 2 })
    const result = await status()
    expect(result.history.map((point) => point.memoryBytes)).toEqual([100, 200])
    expect(result.history[0]?.at).toBeInstanceOf(Date)
  })

  it('projects the disk from the daily readings, and says nothing without a week of them', async () => {
    for (let i = 1; i <= 6; i += 1) {
      await daily.record(
        { day: `2026-12-0${i}`, usedBytes: 10 * GB + i * GB, freeBytes: 50 * GB },
        clock.now(),
      )
    }
    expect((await status()).diskTrend).toMatchObject({ growthBytesPerDay: GB, daysToFull: null })

    await daily.record({ day: '2026-12-07', usedBytes: 17 * GB, freeBytes: 50 * GB }, clock.now())
    const trend = (await status()).diskTrend
    expect(trend.daysToFull).toBe(50)
    expect(trend.days[0]?.at).toEqual(new Date('2026-12-01T00:00:00.000Z'))
  })

  it('has no ceiling of mails when the box sets none', async () => {
    run = makeGetServerStatus({
      probe,
      http,
      load,
      facts,
      wallOwners: owners,
      history,
      daily,
      mailBudget: mail,
      boxFacts: { read: () => FACTS },
      signupGuard: async () => true,
      clock,
      appVersion: '3.26.0',
      minFreeDiskBytes: 2 * GB,
      signupRequiredBytes: 22 * GB,
      mailDailyCap: null,
    })
    expect((await status()).services.mailDailyCap).toBeNull()
  })
})
