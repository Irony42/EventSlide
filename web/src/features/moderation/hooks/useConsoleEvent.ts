import { useCallback, useEffect, useState } from 'react'
import { useRevealSwitch } from '../../../lib/useRevealSwitch'
import { useApi } from '../../../lib/useApi'
import { useLoader } from '../../../lib/useLoader'
import { ApiError } from '../../../lib/http'
import type { StreamSignal } from '../../../lib/realtime/useEventStream'
import type { EventDto } from '../../../lib/api/dto'

/** The signals after which what the console says of the event may no longer be true. */
const EVENT_SIGNALS: readonly string[] = ['event.settingsChanged', 'event.statusChanged']

export interface ConsoleEvent {
  /** `null` until the first read answers. A failed re-read keeps the last answer. */
  readonly event: EventDto | null
  /**
   * The server answered `404 event.notFound`: the access was withdrawn, or the event is gone.
   * The stream cannot say so (an `EventSource` carries no status), so a read asks.
   */
  readonly gone: boolean
  readonly onSignal: (signal: StreamSignal) => void
  readonly onReconnect: () => void
  /**
   * The stream was lost: read again, to tell a withdrawn access from a lost network, and keep
   * asking until it is back, since the access may be withdrawn during the outage.
   */
  readonly onDrop: () => void
}

/** How often a console with no live stream asks whether its event is still within reach. */
export const ACCESS_CHECK_MS = 30_000

/**
 * The event as a moderation console sees it, **kept current** (spec 54, 1.2).
 *
 * The console stays open all evening, and what it says of the screen reads the mode, the status and the
 * reveal: all three change from elsewhere (another device, a schedule, the reveal hour). It reads again
 * on the stream's signals, after a reconnection, and at the reveal hour, which announces nothing.
 */
export const useConsoleEvent = (slug: string | undefined): ConsoleEvent => {
  const api = useApi()
  // The slug whose read was answered "not found", so another event's address starts clean.
  const [goneSlug, setGoneSlug] = useState<string | null>(null)
  const load = useCallback(
    async (signal: AbortSignal) => {
      if (slug === undefined) return null
      try {
        const answer = await api.getEvent(slug, signal)
        setGoneSlug(null)
        return answer
      } catch (cause) {
        if (cause instanceof ApiError && cause.code === 'event.notFound') setGoneSlug(slug)
        throw cause
      }
    },
    [api, slug],
  )
  const { data: event, reload } = useLoader(load)
  useRevealSwitch(event?.reveal, reload)

  const onSignal = useCallback(
    (signal: StreamSignal) => {
      if (EVENT_SIGNALS.includes(signal.type)) reload()
    },
    [reload],
  )

  const gone = slug !== undefined && goneSlug === slug
  const [down, setDown] = useState(false)
  const onDrop = useCallback(() => {
    setDown(true)
    reload()
  }, [reload])
  const onReconnect = useCallback(() => {
    setDown(false)
    reload()
  }, [reload])
  useEffect(() => {
    if (!down || gone) return undefined
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') reload()
    }, ACCESS_CHECK_MS)
    return () => window.clearInterval(timer)
  }, [down, gone, reload])

  return { event, gone, onSignal, onReconnect, onDrop }
}
