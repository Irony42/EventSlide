import { useEffect, useRef, useState } from 'react'

/**
 * One server-sent-events connection per page.
 *
 * Two consumers: the projected wall and the moderation console. Both need the same
 * three properties, and 1.0 shipped none of them — its wall opened a fresh
 * `EventSource` on every render, never reconnected after a drop, and read the pushed
 * payload as data.
 *
 * 1. **Signals, never data.** The server sends `{"type":"photo.moderated"}` and the
 *    consumer refetches. Pushing rows would mean two divergent code paths for the same
 *    state and an authorization decision on the push side, where there is no request
 *    to authorize against (docs/API.md section 7).
 * 2. **One connection, cleaned up.** The connection belongs to the effect, so a
 *    navigation away from the console closes it instead of leaving the browser holding
 *    six streams open for the rest of an eight-hour run.
 * 3. **Reconnect, with a cap.** A venue's network drops. A wall nobody is watching has
 *    to come back on its own, and it must not hammer the server while the server is
 *    the thing that is down.
 * 4. **A watchdog.** A connection that is open and silent is indistinguishable from a
 *    healthy one during a quiet spell — and that is the failure mode that costs a whole
 *    evening, because nothing on screen says anything is wrong. The server sends a
 *    heartbeat every fifteen seconds, so silence is measurable: three missed heartbeats
 *    and the stream is closed and reopened.
 */

/**
 * The frame's `event:` name, from `src/interface/http/routes/streamRoutes.ts`.
 */
const SIGNAL_EVENT = 'change'

/**
 * The heartbeat's `event:` name, from the same file.
 *
 * The heartbeat is also a comment frame, which reaches no listener at all — that is what
 * lets it keep a proxy from closing an idle connection without waking the UI. The named
 * half exists only for the watchdog below: it carries no `id:` and no meaning, and it is
 * never delivered to the consumer. Without it a client cannot tell an hour with no
 * photos from a proxy that stopped forwarding an hour ago.
 */
const HEARTBEAT_EVENT = 'ping'

/**
 * How long a connection may say nothing at all before it is assumed dead.
 *
 * Three heartbeats. Two would turn one late frame on a venue's saturated uplink into a
 * reconnect; a minute or more is long enough for a guest to ask why their photo is not
 * on the wall. The trap this closes is recorded in CLAUDE.md section 9.3: SSE dies
 * silently behind a proxy, and the connection that carries nothing looks exactly like
 * the connection that has nothing to carry.
 */
const SILENCE_TIMEOUT_MS = 45_000

/**
 * `EventSource.CLOSED`, spelled as its value.
 *
 * The constant lives on the constructor, and jsdom has no `EventSource` at all — the
 * test setup installs a stand-in — so reading it off the global would be `undefined`
 * in exactly the environment where the reconnect path is asserted.
 */
const READY_STATE_CLOSED = 2

/**
 * How long the browser's own retry of a dropped stream may stay silent before the hook steps in.
 *
 * Armed only after an `error` that left the stream CONNECTING, which is when the hook stands
 * back so the browser can resend `Last-Event-ID`. A retry that then neither opens nor errors
 * (a proxy that accepts the connection and never answers) would leave nothing armed and the
 * wall "not connected" for the rest of the evening. Much longer than the silence budget: the
 * browser's retry delay is its own, and cutting it short would throw away the cursor it keeps.
 */
const RECONNECT_STALL_MS = 90_000

const BASE_DELAY_MS = 1_000

/**
 * The backoff ceiling. Half a minute is long enough not to hammer a server that is
 * restarting, and short enough that a projector nobody is watching rejoins the stream
 * before the next song ends.
 */
const MAX_DELAY_MS = 30_000 // before jitter: the wait itself may reach 36 s

/**
 * How far the reconnect delay may stray from the backoff, either way (20 %).
 *
 * A server that restarts drops every projector, console and phone in the venue at the same
 * instant; without a spread they all knock again on the same second, on every step of the
 * backoff, and the box that has just come back meets them as one wave.
 */
const JITTER = 0.2

export interface StreamSignal {
  /**
   * The frame's `type`, as sent. Typed as a plain string on purpose: a newer server
   * may emit a signal this build has never heard of, and an invalidation nobody acts
   * on shows as a stale wall — so an unrecognised type is delivered rather than
   * dropped. A consumer compares it with the types it acts on (`DomainEvent['type']` in
   * `src/application/ports/eventBus.ts` is the server's list) and ignores the rest.
   */
  readonly type: string
}

/**
 * The frame body, parsed defensively.
 *
 * The payload crosses a trust boundary like any other server response: a truncated
 * frame, a proxy error page or a future field must leave the page running rather than
 * throw inside an event listener, where nothing would catch it.
 */
const parseSignal = (event: Event): StreamSignal | null => {
  if (!(event instanceof MessageEvent)) return null
  const raw: unknown = event.data
  if (typeof raw !== 'string') return null

  let payload: unknown
  try {
    payload = JSON.parse(raw)
  } catch {
    return null
  }

  if (typeof payload !== 'object' || payload === null || !('type' in payload)) return null
  const { type } = payload
  return typeof type === 'string' ? { type } : null
}

export interface UseEventStreamOptions {
  /** `null` when the page has nothing to subscribe to yet — a slug still resolving. */
  readonly url: string | null
  /** Called with each invalidation signal. Refetch here; do not read a payload. */
  readonly onSignal: (signal: StreamSignal) => void
  /**
   * Called once each time a connection that was delivering is lost — the browser reports an
   * error on it, or the watchdog finds it silent. Not for a connection that never opened,
   * and not for each failed retry of the same outage.
   *
   * The reason is not available, and that is the point of having it: an `EventSource`
   * reports no status, so a stream the server ended because the event is no longer served is
   * indistinguishable here from a venue network dropping. A page that has something to
   * gain from telling the two apart asks the server itself, and this is when.
   */
  readonly onDrop?: () => void
  /**
   * Called each time a connection opens after the stream was lost or failed to open — the
   * browser's own retry succeeding, or the hook's own reconnect. Not for the first
   * connection of a page that opened cleanly.
   *
   * It is the moment to read again. The server keeps a replay log per event only while
   * somebody is connected, and a browser that reopens by hand sends no `Last-Event-ID`, so
   * what happened during the gap may simply never arrive as a signal. A consumer that mirrors
   * server state reads it in full here and does not count on the replay.
   */
  readonly onReconnect?: () => void
  /**
   * Called once, when the first connection of this subscription opens cleanly (a first open that
   * follows a failed attempt is reported to `onReconnect` instead, never to both).
   *
   * A fresh `EventSource` carries no `Last-Event-ID`, so what was published between the page's
   * first read and this open is never replayed. A consumer that cannot afford to miss it (the wall:
   * nobody is there to reload it) reads once more here. It costs that read on every page load, so
   * it is opt-in; a consumer that has no read to spare leaves it out.
   */
  readonly onFirstOpen?: () => void
  readonly enabled?: boolean
  /** A number in [0, 1) for the backoff jitter. Injected so a test decides it; defaults to `Math.random`. */
  readonly random?: () => number
}

export interface EventStreamState {
  /** Surfaced by the UI: a host has to know the queue has stopped updating itself. */
  readonly connected: boolean
}

export const useEventStream = ({
  url,
  onSignal,
  onDrop,
  onReconnect,
  onFirstOpen,
  enabled = true,
  random = Math.random,
}: UseEventStreamOptions): EventStreamState => {
  const [open, setOpen] = useState(false)

  /**
   * The callback is read through a ref so its identity is not a dependency of the
   * connection. A consumer that refetches on a signal re-renders on every signal, and
   * a new function each render would otherwise tear the stream down and rebuild it —
   * losing `Last-Event-ID` every time a photo arrives.
   */
  const listener = useRef(onSignal)
  const dropped = useRef(onDrop)
  const reconnected = useRef(onReconnect)
  const firstOpened = useRef(onFirstOpen)
  const randomness = useRef(random)
  useEffect(() => {
    listener.current = onSignal
    dropped.current = onDrop
    reconnected.current = onReconnect
    firstOpened.current = onFirstOpen
    randomness.current = random
  }, [onSignal, onDrop, onReconnect, onFirstOpen, random])

  useEffect(() => {
    if (!enabled || url === null) return

    let disposed = false
    let attempt = 0
    // Whether the last thing this effect knew about the connection was that it delivers, so a
    // loss is reported once per outage rather than once per failed retry of it.
    let delivering = false
    // Set by any loss or failed attempt, cleared by the next open, which then reports it.
    let gap = false
    // Whether this subscription has opened once: the first open is not a reconnection.
    let opened = false
    let source: EventSource | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    let watchdog: ReturnType<typeof setTimeout> | undefined

    const stopWatchdog = () => {
      if (watchdog === undefined) return
      clearTimeout(watchdog)
      watchdog = undefined
    }

    const lost = () => {
      gap = true
      if (!delivering) return
      delivering = false
      dropped.current?.()
    }

    const connect = () => {
      // `withCredentials`, because the moderation stream is authorized by the host's
      // session cookie and the guest surfaces by their device token.
      const stream = new EventSource(url, { withCredentials: true })
      source = stream

      /**
       * Restarted by anything that arrives — a signal, a heartbeat, the connection
       * opening. Measured as a timer rather than against the clock, so a test decides
       * when the silence is over instead of waiting for it, and so a laptop lid closing
       * does not count the hours it slept as silence.
       */
      const heard = () => {
        stopWatchdog()
        watchdog = setTimeout(() => {
          // Open, and carrying nothing, for three heartbeats. The server would have to
          // be refusing to talk to us for this to be honest quiet, so treat it as a
          // connection the browser has not noticed is dead.
          setOpen(false)
          lost()
          stream.close()
          scheduleReconnect()
        }, SILENCE_TIMEOUT_MS)
      }

      stream.addEventListener('open', () => {
        attempt = 0
        delivering = true
        setOpen(true)
        heard()
        if (gap) {
          gap = false
          reconnected.current?.()
        } else if (!opened) {
          firstOpened.current?.()
        }
        opened = true
      })

      stream.addEventListener(SIGNAL_EVENT, (event) => {
        heard()
        const signal = parseSignal(event)
        if (signal !== null) listener.current(signal)
      })

      // Nothing is delivered to the consumer: a heartbeat says the pipe is alive and
      // means nothing else, and refetching on one would be a request every fifteen
      // seconds from every screen in the venue.
      stream.addEventListener(HEARTBEAT_EVENT, heard)

      stream.addEventListener('error', () => {
        setOpen(false)
        lost()
        /**
         * While the browser leaves the connection in CONNECTING it is retrying by
         * itself, and it is the only party that can resend `Last-Event-ID` — so the
         * replay of what was missed during the drop depends on staying out of its way.
         * Reconnecting by hand is for the case it gives up on: a non-2xx response or a
         * wrong content type, which leaves the stream CLOSED for good.
         *
         * The silence watchdog stands down for the same reason: a browser that is retrying has
         * already noticed, and stepping in would replace its reconnect — the one that
         * still carries the cursor — with a fresh connection that does not. A longer one
         * takes over, for a retry that stalls.
         */
        stopWatchdog()
        if (stream.readyState !== READY_STATE_CLOSED) {
          // Cleared by `open` or any frame (`heard` replaces it with the silence watchdog).
          watchdog = setTimeout(() => {
            setOpen(false)
            lost()
            stream.close()
            scheduleReconnect()
          }, RECONNECT_STALL_MS)
          return
        }
        stream.close()
        scheduleReconnect()
      })
    }

    const scheduleReconnect = () => {
      if (disposed) return
      const backoff = Math.min(BASE_DELAY_MS * 2 ** attempt, MAX_DELAY_MS)
      // Centred on the backoff, so the average wait is the one the tests and the docs name.
      const delay = Math.round(backoff * (1 + (randomness.current() * 2 - 1) * JITTER))
      attempt += 1
      timer = setTimeout(connect, delay)
    }

    connect()

    return () => {
      disposed = true
      stopWatchdog()
      if (timer !== undefined) clearTimeout(timer)
      source?.close()
    }
  }, [url, enabled])

  // Derived rather than reset in the cleanup: a disabled or slug-less stream is not
  // connected by definition, and setting state on the way out of an effect is how a
  // cascading render gets introduced.
  return { connected: enabled && url !== null && open }
}
