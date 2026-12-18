import { DomainError } from '../../../domain/shared/errors'
import type { ClientId, EventId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { SiteClientStats } from '../../../domain/site/clientStats'
import type { SiteClientStatsReader } from '../../ports/siteClientStatsReader'
import { parseSitePageLimit } from './sitePageLimit'

/**
 * One client's figures (`GET /api/site/clients/:clientId/stats`; spec 44, track C): totals over every
 * event, and one entry per event of the page the console is showing (`after` and `limit` are those
 * of `/events`). Counts only. `client.notFound` for a client that does not exist.
 */

export interface GetSiteClientStatsInput {
  readonly clientId: ClientId
  readonly after?: EventId
  readonly limit?: number
}

export interface GetSiteClientStatsDeps {
  readonly stats: SiteClientStatsReader
}

export type GetSiteClientStats = (
  input: GetSiteClientStatsInput,
) => Promise<Result<SiteClientStats, DomainError>>

export const makeGetSiteClientStats =
  ({ stats }: GetSiteClientStatsDeps): GetSiteClientStats =>
  async ({ clientId, after, limit }) => {
    const size = parseSitePageLimit(limit)
    if (!size.ok) return size

    const answer = await stats.read(clientId, {
      ...(after === undefined ? {} : { after }),
      limit: size.value,
    })
    return answer === null ? err(DomainError.notFound('client.notFound')) : ok(answer)
  }
