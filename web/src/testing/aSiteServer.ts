import type { SiteServerDto } from '../lib/api/dto'

const GB = 1_000_000_000

/** The `GET /api/site/server` answer of a healthy box with a day of history, for the Server card's tests. */
export const aSiteServer = (overrides: Partial<SiteServerDto> = {}): SiteServerDto => ({
  health: 'ok',
  identity: {
    appVersion: '3.26.0',
    nodeVersion: 'v22.11.0',
    appStartedAt: '2026-12-15T14:02:00.000Z',
    machineUptimeSeconds: 864_000,
    cores: 4,
  },
  disk: {
    media: { freeBytes: 312 * GB, totalBytes: 400 * GB },
    database: { freeBytes: 312 * GB, totalBytes: 400 * GB, sameDiskAsMedia: true },
  },
  memory: {
    appBytes: 612_000_000,
    appLimitBytes: 2_048_000_000,
    heapBytes: 184_000_000,
    rssBytes: 420_000_000,
    machineTotalBytes: 8 * GB,
    machineFreeBytes: 3 * GB,
  },
  cpu: { load1x100: 42, load5x100: 61, load15x100: 55 },
  loop: { p99Ms: 4, maxMs: 38 },
  database: { fileBytes: 1_200_000_000, walBytes: 8_000_000 },
  temp: { usedBytes: 12_000_000, totalBytes: 256_000_000 },
  http: {
    serverErrors24h: 2,
    lastServerErrorAt: '2026-12-16T22:41:00.000Z',
    medianMs: 38,
    p95Ms: 210,
  },
  signupReserve: { requiredBytes: 23 * GB, allows: true },
  now: {
    uploads: { photosInFlight: 3, photosMax: 12, clipsInFlight: 1, clipsMax: 3 },
    photoProcessing: { running: 1, limit: 2, waiting: 0 },
    clips: { converting: 0, queued: 0, averageSeconds: 41, failed24h: 0 },
    streams: { open: 43, wallScreens: 3 },
    walls: [
      {
        eventId: 'aaaaaaaa-1111-4111-8111-111111111111',
        clientId: '11111111-1111-4111-8111-111111111111',
        clientName: 'Camille et Sacha',
        startsAt: '2026-12-17T18:00:00.000Z',
        screens: 2,
      },
      {
        eventId: 'bbbbbbbb-2222-4222-8222-222222222222',
        clientId: null,
        clientName: null,
        startsAt: null,
        screens: 1,
      },
    ],
    liveEvents: 3,
  },
  services: {
    mailsToday: 38,
    mailDailyCap: 300,
    pushSubscriptions: 412,
    telegramGroups: 3,
    telegramLate: 0,
    checks: [
      { id: 'ffmpeg', state: 'ok' },
      { id: 'mail', state: 'missing' },
    ],
  },
  history: Array.from({ length: 8 }, (_, index) => ({
    at: new Date(Date.UTC(2026, 11, 17, 8 + index, 0)).toISOString(),
    memoryBytes: 500_000_000 + index * 60_000_000,
    load1x100: 20 + index * 15,
    loopP99Ms: 3 + index,
  })),
  diskTrend: {
    days: [
      { at: '2026-12-15T00:00:00.000Z', usedBytes: 86 * GB, freeBytes: 314 * GB },
      { at: '2026-12-16T00:00:00.000Z', usedBytes: 88 * GB, freeBytes: 312 * GB },
    ],
    growthBytesPerDay: 1_500_000_000,
    daysToFull: 200,
  },
  ...overrides,
})
