import type { Transport } from '../../http'
import type { ActivationPeriod, SiteStatsDto } from '../dto'

/** The operator's instance statistics (spec 44, track T): one answer per period. */
export const siteStatsApi = (transport: Transport) => ({
  siteStats: (period: ActivationPeriod, signal?: AbortSignal): Promise<SiteStatsDto> =>
    transport.get('/api/site/stats', { period }, signal),
})
