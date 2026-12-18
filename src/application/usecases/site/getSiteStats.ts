import { FINISHED_MIN_PHOTOS } from '../../../domain/feedback/finishedEvent'
import type { DomainError } from '../../../domain/shared/errors'
import { ok, type Result } from '../../../domain/shared/result'
import {
  buildSiteStats,
  DEFAULT_STATS_PERIOD,
  statsWindows,
  type SiteStats,
  type StatsPeriod,
} from '../../../domain/site/instanceStats'
import type { Clock } from '../../ports/clock'
import type { SiteStatsReader } from '../../ports/siteStatsReader'

/**
 * The operator's statistics of the instance over a period (`GET /api/site/stats`; spec 44).
 * The caller is the operator: the route sits behind `requireOperator`. Aggregates only; the local
 * day and hour are worked out in the instance's time zone, which the composition root names.
 */

export interface GetSiteStatsInput {
  readonly period?: StatsPeriod
}

export interface GetSiteStatsDeps {
  readonly stats: SiteStatsReader
  readonly clock: Clock
  /** The IANA zone the box runs in (`TZ` of the container): where a "day" begins. */
  readonly timeZone: string
}

export type GetSiteStats = (input: GetSiteStatsInput) => Promise<Result<SiteStats, DomainError>>

/** How long an answer is reused: a reload of the page must not rescan `photos` on the connection uploads share. */
export const SITE_STATS_CACHE_MS = 60_000

export const makeGetSiteStats = ({ stats, clock, timeZone }: GetSiteStatsDeps): GetSiteStats => {
  // One answer per period, dropped by time only (never by an event): the figures are a minute stale at worst.
  const kept = new Map<StatsPeriod, { readonly at: number; readonly value: SiteStats }>()

  return async ({ period = DEFAULT_STATS_PERIOD }) => {
    const now = clock.now()
    const cached = kept.get(period)
    if (cached !== undefined && now.getTime() - cached.at < SITE_STATS_CACHE_MS) {
      return ok(cached.value)
    }
    const { current, previous } = statsWindows(period, now)
    const raw = await stats.read({
      window: current,
      previousWindow: previous,
      finishedMinPhotos: FINISHED_MIN_PHOTOS,
    })
    const value = buildSiteStats({
      raw,
      period,
      window: current,
      timeZone,
      finishedMinPhotos: FINISHED_MIN_PHOTOS,
    })
    kept.set(period, { at: now.getTime(), value })
    return ok(value)
  }
}
