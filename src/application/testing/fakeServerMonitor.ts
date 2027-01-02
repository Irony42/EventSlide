import type { EventId } from '../../domain/shared/ids'
import type { DailyDiskReading } from '../../domain/site/diskProjection'
import { createHttpWindow } from '../../domain/site/httpWindow'
import type { HttpMetrics } from '../ports/httpMetrics'
import type { LiveLoad, LiveLoadReader } from '../ports/liveLoad'
import type { ServerFacts, ServerFactsReader } from '../ports/serverFacts'
import type { ServerProbe, ServerReading } from '../ports/serverProbe'
import type { SiteMetricsDaily } from '../ports/siteMetricsDaily'
import type { WallOwner, WallOwnersReader } from '../ports/wallOwners'

/**
 * The doubles of the operator's server monitor (spec 44). Each holds one value a test sets and
 * hands it back; none does arithmetic, so there is nothing to get wrong.
 */

export const GB = 1_000_000_000

/** A box that is fine: 100 GB disks half empty, 2 GB of memory with a 4 GB ceiling, nothing busy. */
export const aServerReading = (change: Partial<ServerReading> = {}): ServerReading => ({
  nodeVersion: 'v22.11.0',
  appUptimeSeconds: 3600,
  machineUptimeSeconds: 86_400,
  cores: 4,
  media: { freeBytes: 50 * GB, totalBytes: 100 * GB },
  database: { freeBytes: 50 * GB, totalBytes: 100 * GB, sameDiskAsMedia: true },
  memory: {
    appBytes: 1 * GB,
    appLimitBytes: 4 * GB,
    heapBytes: 100_000_000,
    rssBytes: 500_000_000,
    machineTotalBytes: 8 * GB,
    machineFreeBytes: 4 * GB,
  },
  cpu: { load1x100: 20, load5x100: 30, load15x100: 40 },
  loop: { p99Ms: 12, maxMs: 40 },
  databaseFiles: { fileBytes: 50_000_000, walBytes: 4_000_000 },
  temp: { usedBytes: 1000, totalBytes: 64_000_000 },
  ...change,
})

export class FakeServerProbe implements ServerProbe {
  reading: ServerReading = aServerReading()
  reads = 0

  async read(): Promise<ServerReading> {
    this.reads += 1
    return this.reading
  }
}

export class FakeHttpMetrics implements HttpMetrics {
  private readonly window = createHttpWindow()

  constructor(private readonly now: () => number) {}

  record(status: number, durationMs: number): void {
    this.window.record(status, durationMs, this.now())
  }

  summary() {
    return this.window.summary(this.now())
  }
}

export const aLiveLoad = (change: Partial<LiveLoad> = {}): LiveLoad => ({
  uploads: { photosInFlight: 1, photosMax: 12, clipsInFlight: 0, clipsMax: 3 },
  photoProcessing: { running: 1, limit: 2, waiting: 0 },
  streams: { open: 5, wallScreens: 0, walls: [] },
  ...change,
})

export class FakeLiveLoad implements LiveLoadReader {
  load: LiveLoad = aLiveLoad()
  read(): LiveLoad {
    return this.load
  }
}

export const someServerFacts = (change: Partial<ServerFacts> = {}): ServerFacts => ({
  clips: { converting: 1, queued: 2, averageSeconds: 45, failed24h: 0 },
  liveEvents: 3,
  pushSubscriptions: 7,
  telegramGroups: 2,
  telegramLate: 0,
  ...change,
})

export class FakeServerFacts implements ServerFactsReader {
  facts: ServerFacts = someServerFacts()
  async read(): Promise<ServerFacts> {
    return this.facts
  }
}

export class FakeWallOwners implements WallOwnersReader {
  readonly owners = new Map<EventId, WallOwner>()
  async ownersOf(eventIds: readonly EventId[]): Promise<ReadonlyMap<EventId, WallOwner>> {
    return new Map([...this.owners].filter(([eventId]) => eventIds.includes(eventId)))
  }
}

export class FakeSiteMetricsDaily implements SiteMetricsDaily {
  readonly rows = new Map<string, { reading: DailyDiskReading; recordedAt: Date }>()

  async record(reading: DailyDiskReading, recordedAt: Date): Promise<void> {
    this.rows.set(reading.day, { reading, recordedAt: new Date(recordedAt.getTime()) })
  }

  async recent(days: number): Promise<readonly DailyDiskReading[]> {
    return [...this.rows.values()]
      .map((row) => row.reading)
      .sort((a, b) => a.day.localeCompare(b.day))
      .slice(-days)
  }

  async purgeBefore(day: string): Promise<number> {
    let removed = 0
    for (const known of [...this.rows.keys()]) {
      if (known < day) {
        this.rows.delete(known)
        removed += 1
      }
    }
    return removed
  }
}
