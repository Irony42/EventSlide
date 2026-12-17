import type { DiagnosticCheckId, DiagnosticState } from '../../../domain/site/diagnostic'
import type { ServerHealthState } from '../../../domain/site/serverHealth'
import type { ServerStatus } from '../../../domain/site/serverStatus'

/**
 * `GET /api/site/server` (spec 44, section 3; docs/API.md §1): the box's room, pulse, load and services.
 * Counts, instants, flags and closed ids; the only free text is the two version strings of `identity`.
 * Instants are ISO text. Disks the box could not read, and the figures that have no ceiling, are `null`.
 */
export interface SiteServerGaugeDto {
  readonly freeBytes: number
  readonly totalBytes: number
}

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
    readonly media: SiteServerGaugeDto | null
    readonly database: (SiteServerGaugeDto & { readonly sameDiskAsMedia: boolean }) | null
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

/** Field by field, so a property added to the status never reaches the wire without being named here. */
export const toSiteServerDto = (status: ServerStatus): SiteServerDto => ({
  health: status.health,
  identity: {
    appVersion: status.identity.appVersion,
    nodeVersion: status.identity.nodeVersion,
    appStartedAt: status.identity.appStartedAt.toISOString(),
    machineUptimeSeconds: status.identity.machineUptimeSeconds,
    cores: status.identity.cores,
  },
  disk: {
    media:
      status.disk.media === null
        ? null
        : { freeBytes: status.disk.media.freeBytes, totalBytes: status.disk.media.totalBytes },
    database:
      status.disk.database === null
        ? null
        : {
            freeBytes: status.disk.database.freeBytes,
            totalBytes: status.disk.database.totalBytes,
            sameDiskAsMedia: status.disk.database.sameDiskAsMedia,
          },
  },
  memory: {
    appBytes: status.memory.appBytes,
    appLimitBytes: status.memory.appLimitBytes,
    heapBytes: status.memory.heapBytes,
    rssBytes: status.memory.rssBytes,
    machineTotalBytes: status.memory.machineTotalBytes,
    machineFreeBytes: status.memory.machineFreeBytes,
  },
  cpu: {
    load1x100: status.cpu.load1x100,
    load5x100: status.cpu.load5x100,
    load15x100: status.cpu.load15x100,
  },
  loop: { p99Ms: status.loop.p99Ms, maxMs: status.loop.maxMs },
  database:
    status.database === null
      ? null
      : { fileBytes: status.database.fileBytes, walBytes: status.database.walBytes },
  temp:
    status.temp === null
      ? null
      : { usedBytes: status.temp.usedBytes, totalBytes: status.temp.totalBytes },
  http: {
    serverErrors24h: status.http.serverErrors24h,
    lastServerErrorAt: status.http.lastServerErrorAt?.toISOString() ?? null,
    medianMs: status.http.medianMs,
    p95Ms: status.http.p95Ms,
  },
  signupReserve: {
    requiredBytes: status.signupReserve.requiredBytes,
    allows: status.signupReserve.allows,
  },
  now: {
    uploads: { ...status.now.uploads },
    photoProcessing: { ...status.now.photoProcessing },
    clips: { ...status.now.clips },
    streams: { ...status.now.streams },
    liveEvents: status.now.liveEvents,
  },
  services: {
    mailsToday: status.services.mailsToday,
    mailDailyCap: status.services.mailDailyCap,
    pushSubscriptions: status.services.pushSubscriptions,
    telegramGroups: status.services.telegramGroups,
    telegramLate: status.services.telegramLate,
    checks: status.services.checks.map((check) => ({ id: check.id, state: check.state })),
  },
  history: status.history.map((point) => ({
    at: point.at.toISOString(),
    memoryBytes: point.memoryBytes,
    load1x100: point.load1x100,
    loopP99Ms: point.loopP99Ms,
  })),
  diskTrend: {
    days: status.diskTrend.days.map((day) => ({
      at: day.at.toISOString(),
      usedBytes: day.usedBytes,
      freeBytes: day.freeBytes,
    })),
    growthBytesPerDay: status.diskTrend.growthBytesPerDay,
    daysToFull: status.diskTrend.daysToFull,
  },
})
