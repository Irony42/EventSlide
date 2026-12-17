import { useEffect, useMemo, useRef, useState } from 'react'
import { useApi } from '../../../lib/useApi'
import { useEventStream } from '../../../lib/realtime/useEventStream'
import { useReadScheduler } from '../../../lib/realtime/useReadScheduler'
import { jitterMs } from '../../../lib/revealGate'

/** After this long hidden the stream is closed and its place on the server freed. */
export const HIDDEN_CLOSE_MS = 60_000
/** A stream that stays down this long while the page is visible is replaced by a slow poll. */
export const DEGRADED_AFTER_MS = 20_000
/** The slow poll's period, give or take {@link POLL_SPREAD_MS}. */
export const POLL_EVERY_MS = 30_000
export const POLL_SPREAD_MS = 5_000
/** A burst of frames makes one read: the window opens at the first. */
export const SIGNAL_DEBOUNCE_MS = 500

export interface FeedSignalsOptions {
  readonly slug: string
  /** The tab is on screen. */
  readonly visible: boolean
  /** Reads the wall again. The loader behind it already collapses reads in flight. */
  readonly read: () => void
  /** A number in [0, 1) for the jitters. Injected so a test decides it. */
  readonly random?: () => number
}

/**
 * Keeps the guest's feed current from the guests' stream (ADR 0026), and never worse than today.
 *
 * - A frame, whatever it says, means "the feed may have changed": one read, after a burst window.
 * - **A hidden page reads nothing**: a signal only marks the feed dirty. Coming back reads once if
 *   something was marked (or if the stream had been closed meanwhile), and not at all otherwise.
 * - **Hidden for a minute, the socket is closed**, which frees its place on the server.
 * - A reconnection, or a drop, reads after a draw of 0 to 3 s, so a server restart is not met by
 *   every phone of the room in the same second. The first open does not read: the gap between the
 *   first read and the stream opening is covered by the next signal and by the return to the page.
 * - **Degraded**: a stream down for 20 s on a visible page (a refusal, a proxy that buffers) is
 *   replaced by a read every 30 s, until it comes back. A refused stream is a slower feed, never a
 *   frozen one.
 */
export const useFeedSignals = ({
  slug,
  visible,
  read,
  random = Math.random,
}: FeedSignalsOptions): { readonly connected: boolean } => {
  const api = useApi()
  const url = useMemo(() => api.guestFeedStreamUrl(slug), [api, slug])
  const scheduler = useReadScheduler(read, {
    debounceMs: SIGNAL_DEBOUNCE_MS,
    tracksSettlement: false,
  })

  const [hiddenLong, setHiddenLong] = useState(false)
  if (visible && hiddenLong) setHiddenLong(false)

  const visibleNow = useRef(visible)
  /** Something may have changed while nobody looked. */
  const dirty = useRef(false)
  /** The stream was closed on purpose while hidden, so what happened meanwhile is unknown. */
  const closedWhileHidden = useRef(false)
  const jitterTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const randomRef = useRef(random)
  useEffect(() => {
    randomRef.current = random
  }, [random])

  useEffect(() => {
    const wasVisible = visibleNow.current
    visibleNow.current = visible
    if (visible && !wasVisible && (dirty.current || closedWhileHidden.current)) {
      dirty.current = false
      closedWhileHidden.current = false
      scheduler.request({ immediate: true })
    }
  }, [visible, scheduler])

  useEffect(() => {
    if (visible) return undefined
    const timer = setTimeout(() => {
      closedWhileHidden.current = true
      setHiddenLong(true)
    }, HIDDEN_CLOSE_MS)
    return () => clearTimeout(timer)
  }, [visible])

  useEffect(
    () => () => {
      if (jitterTimer.current !== undefined) clearTimeout(jitterTimer.current)
    },
    [],
  )

  /** A read that follows a connection event, spread over three seconds. */
  const readSoon = (): void => {
    if (!visibleNow.current) {
      dirty.current = true
      return
    }
    if (jitterTimer.current !== undefined) clearTimeout(jitterTimer.current)
    jitterTimer.current = setTimeout(() => {
      jitterTimer.current = undefined
      scheduler.request({ immediate: true })
    }, jitterMs(randomRef.current()))
  }

  const enabled = visible || !hiddenLong
  const { connected } = useEventStream({
    url,
    enabled,
    random,
    onSignal: () => {
      if (!visibleNow.current) {
        dirty.current = true
        return
      }
      scheduler.request()
    },
    onReconnect: readSoon,
    onDrop: readSoon,
  })

  useEffect(() => {
    if (connected || !visible || !enabled) return undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    const poll = (): void => {
      scheduler.request({ immediate: true })
      const spread = (randomRef.current() * 2 - 1) * POLL_SPREAD_MS
      timer = setTimeout(poll, POLL_EVERY_MS + spread)
    }
    timer = setTimeout(poll, DEGRADED_AFTER_MS)
    return () => {
      if (timer !== undefined) clearTimeout(timer)
    }
  }, [connected, visible, enabled, scheduler])

  return { connected }
}
