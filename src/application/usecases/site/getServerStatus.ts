import type { DomainError } from '../../../domain/shared/errors'
import { ok, type Result } from '../../../domain/shared/result'
import { budgetDayOf } from '../../../domain/notices/mailPreferences'
import { evaluateDiagnostic } from '../../../domain/site/diagnostic'
import { projectDisk } from '../../../domain/site/diskProjection'
import { evaluateServerHealth } from '../../../domain/site/serverHealth'
import { aggregateByQuarterHour, type HistoryBuffer } from '../../../domain/site/serverHistory'
import type { ServerStatus, ServerStatusWall } from '../../../domain/site/serverStatus'
import type { BoxFactsReader } from '../../ports/boxFactsReader'
import type { Clock } from '../../ports/clock'
import type { HttpMetrics } from '../../ports/httpMetrics'
import type { LiveLoadReader, OpenWall } from '../../ports/liveLoad'
import type { MailBudget } from '../../ports/mailBudget'
import type { ServerFactsReader } from '../../ports/serverFacts'
import type { ServerProbe } from '../../ports/serverProbe'
import type { SiteMetricsDaily } from '../../ports/siteMetricsDaily'
import type { WallOwner, WallOwnersReader } from '../../ports/wallOwners'
import type { SignupDiskGuardCheck } from '../signups/signupDiskGuardCheck'

/**
 * The operator's server monitor (`GET /api/site/server`, spec 44, section 3): one reading of the box, the
 * gates, the counters and the services, and the last day's curves. The caller is the operator, behind
 * `requireOperator`; **the answer is declared in the closed vocabulary** (`SERVER_STATUS_SHAPE`) and
 * carries counts, instants, flags and ids, plus the version of the application, Node's, and the name of
 * the client behind each open wall.
 *
 * Whatever the box could not measure is `null` in its own part, and the page says so; one failing
 * `statfs` never makes the whole answer fail.
 */

export interface GetServerStatusDeps {
  readonly probe: ServerProbe
  readonly http: HttpMetrics
  readonly load: LiveLoadReader
  readonly facts: ServerFactsReader
  readonly wallOwners: WallOwnersReader
  readonly history: HistoryBuffer
  readonly daily: SiteMetricsDaily
  readonly mailBudget: Pick<MailBudget, 'used'>
  readonly boxFacts: BoxFactsReader
  readonly signupGuard: SignupDiskGuardCheck
  readonly clock: Clock
  readonly appVersion: string
  /** `MIN_FREE_DISK_BYTES`. */
  readonly minFreeDiskBytes: number
  /** What the signup guard wants free on the media disk (`signupDiskThreshold`). */
  readonly signupRequiredBytes: number
  /** `MAIL_FOLLOWUP_MAX_PER_DAY`, or `null` for no ceiling. */
  readonly mailDailyCap: number | null
}

export interface GetServerStatusInput {
  /** The route's `req.secure`, after the proxy settings, for the HTTPS pill of the diagnostic. */
  readonly requestSecure: boolean
}

export type GetServerStatus = (
  input: GetServerStatusInput,
) => Promise<Result<ServerStatus, DomainError>>

/**
 * The open walls, the most screens first and then by id, so that a list read again every ten seconds
 * does not shuffle. A wall whose event was erased since keeps its line: the lines add up to the total.
 */
const wallsOf = (
  open: readonly OpenWall[],
  owners: ReadonlyMap<OpenWall['eventId'], WallOwner>,
): readonly ServerStatusWall[] =>
  [...open]
    .sort((a, b) => b.screens - a.screens || a.eventId.localeCompare(b.eventId))
    .map(({ eventId, screens }) => {
      const owner = owners.get(eventId)
      return {
        eventId,
        clientId: owner?.client?.id ?? null,
        clientName: owner?.client?.name ?? null,
        startsAt: owner?.startsAt ?? null,
        screens,
      }
    })

export const makeGetServerStatus =
  (deps: GetServerStatusDeps): GetServerStatus =>
  async ({ requestSecure }) => {
    const now = deps.clock.now()
    const nowMs = now.getTime()
    const [reading, facts, mailsToday, signupAllows, dailyReadings] = await Promise.all([
      deps.probe.read(),
      deps.facts.read(now),
      deps.mailBudget.used(budgetDayOf(now)),
      deps.signupGuard(),
      deps.daily.recent(30),
    ])
    const http = deps.http.summary()
    const load = deps.load.read()
    const wallOwners = await deps.wallOwners.ownersOf(
      load.streams.walls.map((wall) => wall.eventId),
    )
    const trend = projectDisk(dailyReadings)

    return ok({
      health: evaluateServerHealth({
        mediaFreeBytes: reading.media?.freeBytes ?? null,
        minFreeDiskBytes: deps.minFreeDiskBytes,
        appMemoryBytes: reading.memory.appBytes,
        appMemoryLimitBytes: reading.memory.appLimitBytes,
        load1x100: reading.cpu.load1x100,
        cores: reading.cores,
        loopP99Ms: reading.loop.p99Ms,
        serverErrorsLastHour: http.serverErrorsLastHour,
      }),
      identity: {
        appVersion: deps.appVersion,
        nodeVersion: reading.nodeVersion,
        appStartedAt: new Date(nowMs - reading.appUptimeSeconds * 1000),
        machineUptimeSeconds: reading.machineUptimeSeconds,
        cores: reading.cores,
      },
      disk: { media: reading.media, database: reading.database },
      memory: reading.memory,
      cpu: reading.cpu,
      loop: reading.loop,
      database: reading.databaseFiles,
      temp: reading.temp,
      http: {
        serverErrors24h: http.serverErrors24h,
        lastServerErrorAt:
          http.lastServerErrorAt === null ? null : new Date(http.lastServerErrorAt),
        medianMs: http.medianMs,
        p95Ms: http.p95Ms,
      },
      signupReserve: { requiredBytes: deps.signupRequiredBytes, allows: signupAllows },
      now: {
        uploads: load.uploads,
        photoProcessing: load.photoProcessing,
        clips: facts.clips,
        streams: { open: load.streams.open, wallScreens: load.streams.wallScreens },
        walls: wallsOf(load.streams.walls, wallOwners),
        liveEvents: facts.liveEvents,
      },
      services: {
        mailsToday,
        mailDailyCap: deps.mailDailyCap,
        pushSubscriptions: facts.pushSubscriptions,
        telegramGroups: facts.telegramGroups,
        telegramLate: facts.telegramLate,
        checks: evaluateDiagnostic(deps.boxFacts.read(), requestSecure),
      },
      history: aggregateByQuarterHour(deps.history.points(), nowMs).map((point) => ({
        at: new Date(point.at),
        memoryBytes: point.memoryBytes,
        load1x100: point.load1x100,
        loopP99Ms: point.loopP99Ms,
      })),
      diskTrend: {
        days: trend.days.map((day) => ({
          at: new Date(`${day.day}T00:00:00.000Z`),
          usedBytes: day.usedBytes,
          freeBytes: day.freeBytes,
        })),
        growthBytesPerDay: trend.growthBytesPerDay,
        daysToFull: trend.daysToFull,
      },
    })
  }
