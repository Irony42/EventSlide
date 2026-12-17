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

export const makeGetSiteStats =
  ({ stats, clock, timeZone }: GetSiteStatsDeps): GetSiteStats =>
  async ({ period = DEFAULT_STATS_PERIOD }) => {
    const { current, previous } = statsWindows(period, clock.now())
    const raw = await stats.read({
      window: current,
      previousWindow: previous,
      finishedMinPhotos: FINISHED_MIN_PHOTOS,
    })
    return ok(
      buildSiteStats({
        raw,
        period,
        window: current,
        timeZone,
        finishedMinPhotos: FINISHED_MIN_PHOTOS,
      }),
    )
  }
