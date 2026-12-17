import { useCallback, useEffect, useRef, useState } from 'react'
import { useApi } from '../../../lib/useApi'
import type { SiteClientStatsDto, SiteEventStatsDto } from '../../../lib/api/dto'
import { useLoader, type LoaderState } from '../../../lib/useLoader'
import { statsByEvent } from '../clientStatsFigures'

/** The page size of `/events` (`DEFAULT_SITE_PAGE_SIZE`): the figures are asked for pages of the same size, so the two line up. */
export const FIGURES_PAGE = 50

/**
 * One client's figures for the card and the first page of the events table beneath it. `clientId`
 * is read already, so nothing is asked for an id that names nobody.
 */
export const useSiteClientStats = (clientId: string): LoaderState<SiteClientStatsDto> => {
  const api = useApi()
  const load = useCallback(
    (signal: AbortSignal): Promise<SiteClientStatsDto> =>
      api.siteClientStats(clientId, { limit: FIGURES_PAGE }, signal),
    [api, clientId],
  )
  return useLoader(load)
}

/**
 * The figures of every event the table lists. The first page comes with the card; when the table
 * loads more events, the figures of that page are asked for with the same cursor `/events` was given
 * (the id of the last event of the page before), so both name the same events. A page whose figures
 * could not be read shows dashes: the table does not wait for them and does not fail on them.
 */
export const useEventFigures = (
  clientId: string,
  eventIds: readonly string[],
  first: SiteClientStatsDto | null,
): ReadonlyMap<string, SiteEventStatsDto> => {
  const api = useApi()
  const [later, setLater] = useState<{
    readonly clientId: string
    readonly rows: ReadonlyMap<string, SiteEventStatsDto>
  }>({ clientId, rows: new Map() })
  const asked = useRef(new Set<string>())
  const mounted = useRef(true)

  // The cursors a page of figures was asked under, for this client only.
  useEffect(() => {
    asked.current = new Set()
  }, [clientId])

  // The cursor of page k is the last event of page k - 1: what `/events` itself was given.
  const pages = Math.ceil(eventIds.length / FIGURES_PAGE)
  const cursors = Array.from(
    { length: Math.max(0, pages - 1) },
    (_, index) => eventIds[(index + 1) * FIGURES_PAGE - 1],
  )
  const key = cursors.join('|')

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    for (const cursor of key === '' ? [] : key.split('|')) {
      if (asked.current.has(cursor)) continue
      asked.current.add(cursor)
      api.siteClientStats(clientId, { after: cursor, limit: FIGURES_PAGE }).then(
        (page) => {
          if (!mounted.current) return
          setLater((previous) => ({
            clientId,
            rows: new Map([
              ...(previous.clientId === clientId ? previous.rows : []),
              ...statsByEvent(page),
            ]),
          }))
        },
        () => undefined,
      )
    }
  }, [api, clientId, key])

  return new Map([...(later.clientId === clientId ? later.rows : []), ...statsByEvent(first)])
}
