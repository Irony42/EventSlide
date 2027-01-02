import { DIAGNOSTIC_CHECKS, DIAGNOSTIC_STATES, type DiagnosticItem } from './diagnostic'
import { field, type FieldShape } from './overviewShape'
import { SERVER_HEALTH_STATES, type ServerHealthState } from './serverHealth'
import type { ClientId, EventId } from '../shared/ids'

/**
 * What the operator sees of the box itself (spec 44, section 3): the machine's room, the process's
 * pulse, the load of the moment, the services, and a day of curves.
 *
 * The same closed vocabulary as the overview rows (`overviewShape.ts`), for the same reason: this is a
 * read model for a person who must never read what a client's guests made. **It declares exactly three
 * `label`s**: the version of the application and the one of Node, written by the build, because the
 * operator has to know what runs; and the name of the client behind an open wall, which the clients page
 * already prints. Everything else is a count, an instant, a flag, an id or a member of a closed set: no
 * path (the media folder, the database file), no host name, no address, and of an event its id and its
 * date, never its name or its slug (D-06). `serverStatusShape.test.ts` pins the three labels by name.
 */

export interface ServerStatusIdentity {
  readonly appVersion: string
  readonly nodeVersion: string
  readonly appStartedAt: Date
  readonly machineUptimeSeconds: number
  readonly cores: number
}

export interface DiskGauge {
  readonly freeBytes: number
  readonly totalBytes: number
}

export interface ServerStatusDisk {
  /** The disk of the photographs; `null` when `statfs` could not read it. */
  readonly media: DiskGauge | null
  /** The disk of the database; `null` when unreadable. `sameDiskAsMedia`: one device holds both. */
  readonly database: (DiskGauge & { readonly sameDiskAsMedia: boolean }) | null
}

export interface ServerStatusMemory {
  /** The cgroup's figure when there is one, the process's resident set otherwise. */
  readonly appBytes: number
  /** The cgroup ceiling; `null` when there is none. */
  readonly appLimitBytes: number | null
  readonly heapBytes: number
  readonly rssBytes: number
  readonly machineTotalBytes: number
  readonly machineFreeBytes: number
}

export interface ServerStatusCpu {
  readonly load1x100: number
  readonly load5x100: number
  readonly load15x100: number
}

export interface ServerStatusLoop {
  readonly p99Ms: number
  readonly maxMs: number
}

export interface ServerStatusDatabase {
  readonly fileBytes: number
  readonly walBytes: number
}

export interface ServerStatusTemp {
  readonly usedBytes: number
  readonly totalBytes: number
}

export interface ServerStatusHttp {
  readonly serverErrors24h: number
  readonly lastServerErrorAt: Date | null
  readonly medianMs: number
  readonly p95Ms: number
}

export interface ServerStatusSignupReserve {
  /** What the signup guard wants free on the media disk. */
  readonly requiredBytes: number
  readonly allows: boolean
}

/** One event that has its wall open now, and on how many screens. */
export interface ServerStatusWall {
  readonly eventId: EventId
  /** The client the event answers to; both `null` when it answers to none or has just been erased. */
  readonly clientId: ClientId | null
  readonly clientName: string | null
  readonly startsAt: Date | null
  readonly screens: number
}

export interface ServerStatusNow {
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
    /** Mean seconds from the clip's arrival to its end over the last day; `null` when none ended. */
    readonly averageSeconds: number | null
    readonly failed24h: number
  }
  readonly streams: { readonly open: number; readonly wallScreens: number }
  /** `streams.wallScreens` event by event, the most screens first. */
  readonly walls: readonly ServerStatusWall[]
  readonly liveEvents: number
}

export interface ServerStatusServices {
  readonly mailsToday: number
  /** `MAIL_FOLLOWUP_MAX_PER_DAY`; `null` when there is no ceiling. */
  readonly mailDailyCap: number | null
  readonly pushSubscriptions: number
  readonly telegramGroups: number
  readonly telegramLate: number
  readonly checks: readonly DiagnosticItem[]
}

export interface ServerStatusPoint {
  readonly at: Date
  readonly memoryBytes: number
  readonly load1x100: number
  readonly loopP99Ms: number
}

export interface ServerStatusDiskTrend {
  readonly days: readonly {
    readonly at: Date
    readonly usedBytes: number
    readonly freeBytes: number
  }[]
  readonly growthBytesPerDay: number
  readonly daysToFull: number | null
}

export interface ServerStatus {
  readonly health: ServerHealthState
  readonly identity: ServerStatusIdentity
  readonly disk: ServerStatusDisk
  readonly memory: ServerStatusMemory
  readonly cpu: ServerStatusCpu
  readonly loop: ServerStatusLoop
  readonly database: ServerStatusDatabase | null
  readonly temp: ServerStatusTemp | null
  readonly http: ServerStatusHttp
  readonly signupReserve: ServerStatusSignupReserve
  readonly now: ServerStatusNow
  readonly services: ServerStatusServices
  readonly history: readonly ServerStatusPoint[]
  readonly diskTrend: ServerStatusDiskTrend
}

type ShapeOf<T> = { readonly [K in keyof T]-?: FieldShape }

const gauge = {
  freeBytes: field.count,
  totalBytes: field.count,
} satisfies ShapeOf<DiskGauge>

const STATUS_FIELDS = {
  health: field.oneOf(SERVER_HEALTH_STATES),
  identity: field.object({
    appVersion: field.label(
      'the version of the application, written by the build: the operator must know what runs',
    ),
    nodeVersion: field.label(
      "the version of Node that runs it, from the runtime itself: the operator must know the platform's age",
    ),
    appStartedAt: field.instant,
    machineUptimeSeconds: field.count,
    cores: field.count,
  } satisfies ShapeOf<ServerStatusIdentity>),
  disk: field.object({
    media: field.nullable(field.object(gauge)),
    database: field.nullable(field.object({ ...gauge, sameDiskAsMedia: field.flag })),
  } satisfies ShapeOf<ServerStatusDisk>),
  memory: field.object({
    appBytes: field.count,
    appLimitBytes: field.nullable(field.count),
    heapBytes: field.count,
    rssBytes: field.count,
    machineTotalBytes: field.count,
    machineFreeBytes: field.count,
  } satisfies ShapeOf<ServerStatusMemory>),
  cpu: field.object({
    load1x100: field.count,
    load5x100: field.count,
    load15x100: field.count,
  } satisfies ShapeOf<ServerStatusCpu>),
  loop: field.object({
    p99Ms: field.count,
    maxMs: field.count,
  } satisfies ShapeOf<ServerStatusLoop>),
  database: field.nullable(
    field.object({
      fileBytes: field.count,
      walBytes: field.count,
    } satisfies ShapeOf<ServerStatusDatabase>),
  ),
  temp: field.nullable(
    field.object({
      usedBytes: field.count,
      totalBytes: field.count,
    } satisfies ShapeOf<ServerStatusTemp>),
  ),
  http: field.object({
    serverErrors24h: field.count,
    lastServerErrorAt: field.nullable(field.instant),
    medianMs: field.count,
    p95Ms: field.count,
  } satisfies ShapeOf<ServerStatusHttp>),
  signupReserve: field.object({
    requiredBytes: field.count,
    allows: field.flag,
  } satisfies ShapeOf<ServerStatusSignupReserve>),
  now: field.object({
    uploads: field.object({
      photosInFlight: field.count,
      photosMax: field.count,
      clipsInFlight: field.count,
      clipsMax: field.count,
    }),
    photoProcessing: field.object({
      running: field.count,
      limit: field.count,
      waiting: field.count,
    }),
    clips: field.object({
      converting: field.count,
      queued: field.count,
      averageSeconds: field.nullable(field.count),
      failed24h: field.count,
    }),
    streams: field.object({ open: field.count, wallScreens: field.count }),
    walls: field.list(
      field.object({
        eventId: field.id,
        clientId: field.nullable(field.id),
        clientName: field.nullable(
          field.label(
            "the client's own name, which the clients page already prints: whose wall is open",
          ),
        ),
        startsAt: field.nullable(field.instant),
        screens: field.count,
      } satisfies ShapeOf<ServerStatusWall>),
    ),
    liveEvents: field.count,
  } satisfies ShapeOf<ServerStatusNow>),
  services: field.object({
    mailsToday: field.count,
    mailDailyCap: field.nullable(field.count),
    pushSubscriptions: field.count,
    telegramGroups: field.count,
    telegramLate: field.count,
    checks: field.list(
      field.object({
        id: field.oneOf(DIAGNOSTIC_CHECKS),
        state: field.oneOf(DIAGNOSTIC_STATES),
      }),
    ),
  } satisfies ShapeOf<ServerStatusServices>),
  history: field.list(
    field.object({
      at: field.instant,
      memoryBytes: field.count,
      load1x100: field.count,
      loopP99Ms: field.count,
    } satisfies ShapeOf<ServerStatusPoint>),
  ),
  diskTrend: field.object({
    days: field.list(
      field.object({ at: field.instant, usedBytes: field.count, freeBytes: field.count }),
    ),
    growthBytesPerDay: field.count,
    daysToFull: field.nullable(field.count),
  } satisfies ShapeOf<ServerStatusDiskTrend>),
} satisfies ShapeOf<ServerStatus>

export const SERVER_STATUS_SHAPE: FieldShape = field.object(STATUS_FIELDS)
