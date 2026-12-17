import { useCallback } from 'react'
import { useApi } from '../../../lib/useApi'
import type { SiteClientStatsDto } from '../../../lib/api/dto'
import { useLoader, type LoaderState } from '../../../lib/useLoader'

/** The most events the page asks the figures for: the page size `/events` is capped at. */
const PAGE = 200

/**
 * One client's figures, read once for the card and the events table beneath it. The events of the
 * table are paged, the figures are asked for the first two hundred (the same ones the first pages of
 * the table list), which is more events than a client has: an event beyond them shows a dash.
 */
export const useSiteClientStats = (clientId: string): LoaderState<SiteClientStatsDto> => {
  const api = useApi()
  const load = useCallback(
    async (signal: AbortSignal): Promise<SiteClientStatsDto> => {
      return api.siteClientStats(clientId, { limit: PAGE }, signal)
    },
    [api, clientId],
  )
  return useLoader(load)
}
