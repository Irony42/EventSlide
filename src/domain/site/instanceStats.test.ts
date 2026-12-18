import { describe, expect, it } from 'vitest'
import { MS_PER_DAY } from '../shared/time'
import { pathsOfKind, shapeViolations } from './overviewShape'
import {
  DAILY_MAX_DAYS,
  GUEST_SIZE_BUCKETS,
  PHOTO_SIZE_BUCKETS,
  SITE_STATS_RAW_SHAPE,
  SITE_STATS_SHAPE,
  SMALL_EVENING_BYTES,
  buildSiteStats,
  changeOf,
  histogram,
  localSeries,
  median,
  statsWindows,
  type MediaTotals,
  type SiteStatsRaw,
} from './instanceStats'

const NOW = new Date('2026-12-17T12:30:00.000Z')

const totals = (over: Partial<MediaTotals> = {}): MediaTotals => ({
  photos: 10,
  clips: 2,
  clipMs: 90_400,
  photoBytes: 1_000,
  clipBytes: 5_000,
  senders: 4,
  highlighted: 1,
  guestsArrived: 6,
  guestsChannel: 2,
  reactions: 7,
  eventsHeld: 1,
  ...over,
})

const locales = { fr: 1, en: 2, de: 3, es: 4, it: 5, nl: 6, pt: 7 }

const raw = (over: Partial<SiteStatsRaw> = {}): SiteStatsRaw => ({
  totals: totals(),
  previous: totals({ photos: 5, clips: 2, reactions: 7 }),
  events: [
    { guestPhotos: 3, guests: 10, bytes: 100 },
    { guestPhotos: 12, guests: 30, bytes: SMALL_EVENING_BYTES },
    { guestPhotos: 20, guests: 200, bytes: 5 },
  ],
  hourly: [{ hour: new Date('2026-12-16T22:00:00.000Z'), photos: 3, clips: 1 }],
  peak: { perMinute: 4, at: new Date('2026-12-16T22:10:00.000Z') },
  refusals: { busy: 1, tooLarge: 2, quotaReached: 3 },
  origin: { app: 8, channel: 3, host: 1 },
  fate: { published: 7, pending: 2, rejected: 1, hidden: 1, takenDown: 1 },
  moderation: { manual: 3, auto: 4 },
  languages: { hosts: locales, invitations: locales, guests: null, signups: locales },
  evenings: {
    reactionsByKind: { love: 1, laugh: 2, wow: 3, cheers: 4, clap: 5 },
    withMissions: 1,
    withoutMissions: 2,
    missionPhotos: 3,
    guestbookWords: 4,
    guestbookVoices: 1,
    eventsWithWords: 2,
    invitationsOpen: 1,
    rsvpYes: 5,
    rsvpNo: 1,
    households: 2,
    announcements: 3,
    remoteEvents: 1,
  },
  albums: {
    activeShareLinks: 2,
    linkOpens: 9,
    archiveDownloads: 3,
    booksRequested: 1,
    booksReady: 1,
    reelsReady: 1,
    purgeHeld: 0,
  },
  accounts: {
    clients: 3,
    clientsCreated: 1,
    clientsSuspended: 0,
    accounts: 4,
    accountsSeen: 2,
    withSecondFactor: 1,
    events: 5,
    eventsCreated: 2,
    eventsLive: 1,
    ratings: 3,
    ratingSum: 13,
    feedbackNew: 1,
    promisedBytes: 100,
    usedBytes: 50,
    signups: {
      unconfirmed: 0,
      pending: 1,
      approving: 0,
      approved: 2,
      refused: 0,
      expired: 1,
    },
  },
  ...over,
})

const build = (r: SiteStatsRaw, timeZone = 'UTC') =>
  buildSiteStats({
    raw: r,
    period: '7d',
    window: statsWindows('7d', NOW).current,
    timeZone,
    finishedMinPhotos: 10,
  })

describe('statsWindows', () => {
  it('puts the previous window of the same length right before the current one', () => {
    const { current, previous } = statsWindows('7d', NOW)
    expect(current.until).toEqual(NOW)
    expect(current.since).toEqual(new Date(NOW.getTime() - 7 * MS_PER_DAY))
    expect(previous).toEqual({
      since: new Date(NOW.getTime() - 14 * MS_PER_DAY),
      until: current.since,
    })
  })

  it('has no previous window for all time', () => {
    expect(statsWindows('all', NOW)).toEqual({
      current: { since: null, until: NOW },
      previous: null,
    })
  })
})

describe('median', () => {
  it('is null for nothing, the middle for an odd count and the rounded mean for an even one', () => {
    expect(median([])).toBeNull()
    expect(median([9, 1, 5])).toBe(5)
    expect(median([1, 2, 4, 9])).toBe(3)
    expect(median([1, 2])).toBe(2)
  })
})

describe('histogram', () => {
  it('puts a value in the bucket whose floor it reaches, and lists every bucket', () => {
    const result = histogram(
      [1, 49, 50, 199, 200, 999, 1000, 5000, 0],
      PHOTO_SIZE_BUCKETS,
      [1, 50, 200, 500, 1000],
    )
    expect(result).toEqual([
      { bucket: '1-49', events: 2 },
      { bucket: '50-199', events: 2 },
      { bucket: '200-499', events: 1 },
      { bucket: '500-999', events: 1 },
      { bucket: '1000+', events: 2 },
    ])
  })
})

describe('changeOf', () => {
  it('gives the size and the direction of the move, null from zero', () => {
    expect(changeOf(15, 10)).toEqual({ previous: 10, percent: 50, direction: 'up' })
    expect(changeOf(5, 10)).toEqual({ previous: 10, percent: 50, direction: 'down' })
    expect(changeOf(10, 10)).toEqual({ previous: 10, percent: 0, direction: 'same' })
    expect(changeOf(3, 0)).toEqual({ previous: 0, percent: null, direction: 'up' })
  })
})

describe('localSeries', () => {
  const hour = (iso: string, photos: number, clips = 0) => ({ hour: new Date(iso), photos, clips })

  it('moves an hour counted in UTC to the local day and hour', () => {
    // 23:00 UTC on Saturday 12 Dec is Sunday 13 Dec 00:00 in Paris (UTC+1 in winter).
    const window = {
      since: new Date('2026-12-12T00:00:00.000Z'),
      until: new Date('2026-12-14T00:00:00.000Z'),
    }
    const { daily, heatmap } = localSeries(
      [hour('2026-12-12T23:00:00.000Z', 4, 1)],
      window,
      'Europe/Paris',
    )
    expect(daily.find((d) => d.photos > 0)?.photos).toBe(4)
    const sunday = daily.filter((d) => d.photos > 0)[0]
    expect(sunday?.day.toISOString()).toBe('2026-12-12T23:00:00.000Z')
    const cell = heatmap.find((c) => c.weekday === 6 && c.hour === 0)
    expect(cell?.average100).toBeGreaterThan(0)
    expect(heatmap.find((c) => c.weekday === 5 && c.hour === 23)?.average100).toBe(0)
  })

  it('averages a cell over the days of its weekday in the series', () => {
    const window = {
      since: new Date('2026-12-07T00:00:00.000Z'),
      until: new Date('2026-12-21T00:00:00.000Z'),
    }
    const hours = [hour('2026-12-07T10:00:00.000Z', 2), hour('2026-12-14T10:00:00.000Z', 4)]
    const { heatmap } = localSeries(hours, window, 'UTC')
    // Mondays 7, 14 and 21 are in the series: (2 + 4) / 3 = 2.00
    expect(heatmap).toHaveLength(168)
    expect(heatmap.find((c) => c.weekday === 0 && c.hour === 10)?.average100).toBe(200)
  })

  it('counts the repeated hour of the autumn change once, in one cell', () => {
    const window = {
      since: new Date('2026-10-25T00:00:00.000Z'),
      until: new Date('2026-10-26T00:00:00.000Z'),
    }
    // 00:00Z and 01:00Z are both 02:00 local in Paris on 25 October 2026 (clocks go back at 01:00Z).
    const hours = [hour('2026-10-25T00:00:00.000Z', 1), hour('2026-10-25T01:00:00.000Z', 2)]
    const { heatmap, daily } = localSeries(hours, window, 'Europe/Paris')
    expect(heatmap.find((c) => c.weekday === 6 && c.hour === 2)?.average100).toBeGreaterThan(0)
    expect(daily.reduce((sum, d) => sum + d.photos, 0)).toBe(3)
  })

  it('starts at the first media for all time, is empty with none, and never goes past the cap', () => {
    expect(localSeries([], { since: null, until: NOW }, 'UTC').daily).toEqual([])
    const old = [hour('2020-01-01T10:00:00.000Z', 5), hour('2026-12-17T10:00:00.000Z', 1)]
    const { daily } = localSeries(old, { since: null, until: NOW }, 'UTC')
    expect(daily.length).toBeLessThanOrEqual(DAILY_MAX_DAYS + 1)
    expect(daily.reduce((s, d) => s + d.photos, 0)).toBe(1)
  })

  it('has seven weekdays of 24 hours even when nothing was received', () => {
    const { heatmap } = localSeries([], { since: null, until: NOW }, 'UTC')
    expect(heatmap).toHaveLength(168)
    expect(heatmap.every((c) => c.average100 === 0)).toBe(true)
  })

  it('leaves a cell at zero when its weekday is not in the series', () => {
    const window = {
      since: new Date('2026-12-17T00:00:00.000Z'),
      until: new Date('2026-12-17T05:00:00.000Z'),
    }
    const { heatmap } = localSeries([hour('2026-12-17T01:00:00.000Z', 1)], window, 'UTC')
    expect(heatmap.find((c) => c.weekday === 0 && c.hour === 1)?.average100).toBe(0)
    expect(heatmap.find((c) => c.weekday === 3 && c.hour === 1)?.average100).toBe(100)
  })
})

describe('buildSiteStats', () => {
  it('derives the page figures from the raw aggregates', () => {
    const stats = build(raw())

    expect(stats.activity).toMatchObject({
      photos: 10,
      clips: 2,
      clipSeconds: 90,
      bytesReceived: 6_000,
      averagePhotoBytes: 100,
      averageClipBytes: 2_500,
      medianPhotosPerEvent: 16,
    })
    expect(stats.activity.changes?.photos).toEqual({ previous: 5, percent: 100, direction: 'up' })
    expect(stats.activity.changes?.reactions.direction).toBe('same')
    expect(stats.load).toEqual({
      peakPerMinute: 4,
      peakAt: new Date('2026-12-16T22:10:00.000Z'),
      busy: 1,
      tooLarge: 2,
      quotaReached: 3,
    })
    expect(stats.sizes.photos.map((b) => b.events)).toEqual([3, 0, 0, 0, 0])
    expect(stats.sizes.guests.map((b) => b.bucket)).toEqual([...GUEST_SIZE_BUCKETS])
    expect(stats.sizes.guests.map((b) => b.events)).toEqual([1, 1, 0, 1])
    expect(stats.sizes.smallEvenings).toEqual({ events: 2, of: 3 })
    expect(stats.accounts.averageRating10).toBe(43)
    expect(stats.accounts).not.toHaveProperty('ratingSum')
  })

  it('has no change for all time, no average from nothing and no median without a held evening', () => {
    const stats = buildSiteStats({
      raw: raw({
        totals: totals({ photos: 0, clips: 0 }),
        previous: null,
        events: [{ guestPhotos: 2, guests: 1, bytes: 1 }],
        accounts: { ...raw().accounts, ratings: 0, ratingSum: 0 },
      }),
      period: 'all',
      window: statsWindows('all', NOW).current,
      timeZone: 'UTC',
      finishedMinPhotos: 10,
    })
    expect(stats.activity.changes).toBeNull()
    expect(stats.activity.averagePhotoBytes).toBeNull()
    expect(stats.activity.averageClipBytes).toBeNull()
    expect(stats.activity.medianPhotosPerEvent).toBeNull()
    expect(stats.accounts.averageRating10).toBeNull()
    expect(stats.since).toBeNull()
  })

  it('answers in the declared shape, with no free text anywhere', () => {
    expect(shapeViolations(SITE_STATS_SHAPE, build(raw()))).toEqual([])
    expect(pathsOfKind(SITE_STATS_SHAPE, 'label')).toEqual([])
    expect(pathsOfKind(SITE_STATS_RAW_SHAPE, 'label')).toEqual([])
    expect(shapeViolations(SITE_STATS_RAW_SHAPE, raw())).toEqual([])
  })
})
