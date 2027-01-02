import type { DiagnosticCheckId, DiagnosticState } from './site'

/** The box's own verdict on itself: one word, from fixed thresholds on the server. */
export type ServerHealthState = 'ok' | 'watch' | 'alert'

/**
 * `GET /api/site/server` (spec 44, section 3; docs/API.md): the box's room, pulse, load and services.
 * Counts, instants, flags and ids; the only free text is the two version strings of `identity` and the
 * client's name behind each open wall.
 * Instants are ISO text. Disks the box could not read, and the figures that have no ceiling, are `null`.
 */
export interface SiteServerDto {
  readonly health: ServerHealthState
  readonly identity: {
    readonly appVersion: string
    readonly nodeVersion: string
    readonly appStartedAt: string
    readonly machineUptimeSeconds: number
    readonly cores: number
  }
  readonly disk: {
    readonly media: { readonly freeBytes: number; readonly totalBytes: number } | null
    readonly database: {
      readonly freeBytes: number
      readonly totalBytes: number
      readonly sameDiskAsMedia: boolean
    } | null
  }
  readonly memory: {
    readonly appBytes: number
    readonly appLimitBytes: number | null
    readonly heapBytes: number
    readonly rssBytes: number
    readonly machineTotalBytes: number
    readonly machineFreeBytes: number
  }
  readonly cpu: {
    readonly load1x100: number
    readonly load5x100: number
    readonly load15x100: number
  }
  readonly loop: { readonly p99Ms: number; readonly maxMs: number }
  readonly database: { readonly fileBytes: number; readonly walBytes: number } | null
  readonly temp: { readonly usedBytes: number; readonly totalBytes: number } | null
  readonly http: {
    readonly serverErrors24h: number
    readonly lastServerErrorAt: string | null
    readonly medianMs: number
    readonly p95Ms: number
  }
  readonly signupReserve: { readonly requiredBytes: number; readonly allows: boolean }
  readonly now: {
    readonly uploads: {
      readonly photosInFlight: number
      readonly photosMax: number
      readonly clipsInFlight: number
      readonly clipsMax: number
    }
    readonly photoProcessing: {
      readonly running: number
      readonly limit: number
      readonly waiting: number
    }
    readonly clips: {
      readonly converting: number
      readonly queued: number
      readonly averageSeconds: number | null
      readonly failed24h: number
    }
    readonly streams: { readonly open: number; readonly wallScreens: number }
    /** `streams.wallScreens` event by event, the most screens first. Never the event's name or slug. */
    readonly walls: readonly {
      readonly eventId: string
      readonly clientId: string | null
      readonly clientName: string | null
      readonly startsAt: string | null
      readonly screens: number
    }[]
    readonly liveEvents: number
  }
  readonly services: {
    readonly mailsToday: number
    readonly mailDailyCap: number | null
    readonly pushSubscriptions: number
    readonly telegramGroups: number
    readonly telegramLate: number
    readonly checks: readonly { readonly id: DiagnosticCheckId; readonly state: DiagnosticState }[]
  }
  readonly history: readonly {
    readonly at: string
    readonly memoryBytes: number
    readonly load1x100: number
    readonly loopP99Ms: number
  }[]
  readonly diskTrend: {
    readonly days: readonly {
      readonly at: string
      readonly usedBytes: number
      readonly freeBytes: number
    }[]
    readonly growthBytesPerDay: number
    readonly daysToFull: number | null
  }
}
