import { useCallback, useEffect, useState } from 'react'
import type { SiteServerDto } from '../../../lib/api/dto'
import { useApi } from '../../../lib/useApi'
import { useLoader, type LoaderState } from '../../../lib/useLoader'

export const SERVER_POLL_MS = 10_000

export interface ServerReading {
  readonly server: LoaderState<SiteServerDto>
  readonly paused: boolean
  readonly setPaused: (paused: boolean) => void
  /** Whole seconds since the last answer arrived, or `null` before the first one. */
  readonly secondsAgo: number | null
  /** The clock of the page, advanced every second (for "started 2 days ago"). */
  readonly nowMs: number
}

/**
 * The server monitor's reading, asked again every ten seconds while the tab is visible and the operator
 * has not paused it (spec 44). A hidden tab asks nothing; coming back to it asks at once. A failed
 * read keeps the last figures on screen (`useLoader` does) and the card says that they are stale.
 */
export const useServerReading = (): ServerReading => {
  const api = useApi()
  const [readAt, setReadAt] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [paused, setPaused] = useState(false)

  const load = useCallback(
    async (signal: AbortSignal) => {
      const answer = await api.siteServer(signal)
      if (!signal.aborted) setReadAt(Date.now())
      return answer
    },
    [api],
  )
  const server = useLoader(load)
  const reload = server.reload

  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(tick)
  }, [])

  useEffect(() => {
    if (paused) return undefined
    const poll = window.setInterval(() => {
      if (document.visibilityState === 'visible') reload()
    }, SERVER_POLL_MS)
    const comeBack = () => {
      if (document.visibilityState === 'visible') reload()
    }
    document.addEventListener('visibilitychange', comeBack)
    return () => {
      window.clearInterval(poll)
      document.removeEventListener('visibilitychange', comeBack)
    }
  }, [paused, reload])

  return {
    server,
    nowMs: now,
    paused,
    setPaused,
    secondsAgo: readAt === null ? null : Math.max(0, Math.floor((now - readAt) / 1000)),
  }
}
