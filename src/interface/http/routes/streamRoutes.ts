import { Router, type RequestHandler, type Response } from 'express'
import type { DomainEvent, Unsubscribe } from '../../../application/ports/eventBus'
import type { Logger } from '../../../application/ports/logger'
import type { LiveLoad } from '../../../application/ports/liveLoad'
import type { WallScreens } from '../../../application/ports/wallScreens'
import { canReceiveSignal, type SignalAudience } from '../../../domain/shared/signalAudience'
import type { DomainError } from '../../../domain/shared/errors'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { EventId, UserId } from '../../../domain/shared/ids'
import {
  requireCapability,
  requireGuest,
  resolvePublicEvent,
  rehearsalIsOpen,
} from '../middleware/authz'
import { guestScopeOf, publicEventOf } from '../middleware/scope'
import {
  STREAM_RETRY_AFTER_SECONDS,
  guestFeedStreamLimiter,
  streamConnectionLimiter,
} from '../middleware/rateLimit'
import { sendErrorAt } from '../presenters/send'
import type { HttpDeps } from '../types'
import {
  GUEST_STREAMS_PER_EVENT,
  createGuestFeedState,
  openGuestFeedIn,
  type GuestFeedState,
  type GuestStreamOptions,
} from '../realtime/guestFeedStream'
import {
  HEARTBEAT_EVENT,
  HEARTBEAT_MS,
  REPLAY_BUFFER,
  UNSERVED_RETRY_MS,
} from '../realtime/streamTiming'

/**
 * Server-sent events, one channel per event.
 *
 * Every rule below is load-bearing, and 1.0 broke most of them:
 *
 * - **Per-event channels.** The bus filters by event id before a listener is called.
 *   1.0 had a single global `EventEmitter` and each connection compared party names
 *   *inside* its own callback, with a fallback to the string `'myParty'` — so every
 *   projector received every event's activity and was trusted to ignore what was not
 *   its own.
 * - **`flushHeaders()` immediately**, plus `X-Accel-Buffering: no`. Without them nginx
 *   buffers the response and the wall looks frozen while photos are in fact arriving.
 * - **A heartbeat comment frame.** Proxies and mobile networks close an idle
 *   connection after 30–60 seconds. 1.0 sent nothing between events, so a quiet spell
 *   silently ended the stream and the wall stopped updating for the rest of the night
 *   with no visible failure.
 * - **An `id:` on every frame, and `Last-Event-ID` honoured.** A projector whose
 *   connection drops for thirty seconds must not miss the photos published while it
 *   was away. The id is the bus's delivery sequence, so every client watching one event
 *   sees the *same* number for the same fact — it was minted inside each subscriber's
 *   callback, which gave N clients N id spaces and quietly divided the replay window by
 *   the number of connected screens.
 * - **A refusal is a refusal.** Past the bus's per-event subscriber cap the connection
 *   is answered `503` before a single header is written. Answering `200` and then
 *   nothing is the failure this channel cannot have: the wall keeps saying "connected"
 *   and stops updating for the rest of the evening.
 * - **The payload is an invalidation signal, not the data.** The client refetches.
 *   Pushing rows would mean two divergent code paths for the same state, and an
 *   authorization decision on the push side where there is no request to authorize
 *   against.
 */

interface Signal {
  readonly id: number
  readonly type: DomainEvent['type']
}

/**
 * A per-event ring buffer, so a reconnecting client can replay what it missed.
 *
 * One entry per **delivered fact**, not per client that saw it. The id is the bus's
 * delivery sequence rather than a counter of this log's own: every connection watching
 * an event records the same fact under the same id, so the first to arrive creates the
 * entry and the rest are handed it back. Numbering here — once per subscriber callback —
 * is what gave six connected screens six private id spaces and a replay window of ten
 * signals instead of sixty-four.
 */
class SignalLog {
  private readonly entries: Signal[] = []

  record(sequence: number, type: DomainEvent['type']): Signal {
    // The bus delivers one announcement to every subscriber synchronously, so the entry
    // a sibling connection just created is necessarily the last one.
    const last = this.entries[this.entries.length - 1]
    if (last !== undefined && last.id === sequence) return last

    const signal: Signal = { id: sequence, type }
    this.entries.push(signal)
    if (this.entries.length > REPLAY_BUFFER) this.entries.shift()
    return signal
  }

  since(lastId: number): readonly Signal[] {
    return this.entries.filter((entry) => entry.id > lastId)
  }
}

/**
 * One event's replay log, and how many connections are holding it open.
 *
 * The count is what bounds the map: an event that is being watched has an entry, and an
 * event nobody is watching has none. The log used to be keyed by event id and kept for
 * the process lifetime, so a purged event left its buffer behind for good — small, but
 * unbounded in the only dimension that matters, and mutable state with no owner.
 */
interface Channel {
  readonly log: SignalLog
  connections: number
}

/**
 * The state of one server's streams, owned by whoever built it (ARCH-01).
 *
 * It used to be module state, so two `buildServer()` in one process (every HTTP test, and anything
 * else that builds two) shared the replay log and the list of open connections: a signal delivered
 * on one box was replayed to a client of the other, and draining one ended the other's streams.
 * `src/main/container.ts` builds one hub for the box and hands it to the server and to the
 * shutdown that drains it.
 */
interface HubState {
  readonly channels: Map<EventId, Channel>
  /**
   * Every response currently holding an SSE connection open, across every event.
   *
   * What {@link StreamHub.drain} ends at shutdown. Separate from `channels`, which is keyed by
   * event and torn down once its last connection goes: this is the flat set of sockets themselves,
   * which `main/index.ts` has to reach without knowing which events are being watched.
   */
  readonly openConnections: Set<Response>
  /**
   * How many connections of the **public wall** audience are open, per event (spec 40, 2.8). Not the
   * channel's `connections`, which counts the moderation console too: a console is not a screen.
   * An entry exists only while its count is above zero.
   */
  readonly wallScreens: Map<EventId, number>
  /** The guests' feed channels (`guestFeedStream.ts`): one per event, however many phones. */
  readonly guestFeeds: GuestFeedState
}

const acquireChannel = (state: HubState, eventId: EventId): Channel => {
  const existing = state.channels.get(eventId)
  if (existing !== undefined) {
    existing.connections += 1
    return existing
  }
  const created: Channel = { log: new SignalLog(), connections: 1 }
  state.channels.set(eventId, created)
  return created
}

const releaseChannel = (state: HubState, eventId: EventId): void => {
  const channel = state.channels.get(eventId)
  if (channel === undefined) return
  channel.connections -= 1
  if (channel.connections <= 0) state.channels.delete(eventId)
}

const writeSignal = (res: Response, signal: Signal): void => {
  res.write(`id: ${signal.id}\nevent: change\ndata: ${JSON.stringify({ type: signal.type })}\n\n`)
}

const parseLastEventId = (raw: string | undefined): number => {
  if (raw === undefined) return 0
  const parsed = Number.parseInt(raw, 10)
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : 0
}

export interface StreamOptions {
  readonly deps: HttpDeps
  readonly logger: Logger
  readonly eventId: EventId
  readonly lastEventId: string | undefined
  readonly res: Response
  /**
   * What the beat does when the event is no longer served to whoever opened the stream. `'ends'` is
   * the public wall's: the question that opened it is asked again (`Event.servesPublicWall`: the
   * lifecycle serves the wall and the client is not suspended, G2-14), so an archived event or a
   * suspended client closes the feed, the answer an unknown event gets. `'serves'` is the
   * moderation console's: its members keep their reads while the client is frozen or the event is
   * archived, so only an event that is gone ends it. Absent means `'ends'`, the refusal. (Named for
   * the suspension it was written for; it now covers the lifecycle as well.)
   */
  readonly suspension?: 'ends' | 'serves'
  /**
   * The account behind a moderation feed (G2-14 part 3, plan item A-22). Its authority is read again at
   * every beat, as it is on every request: an account that was switched off or deleted since the
   * feed opened, or that lost its place in the event, is told to wait and ended, so a console left
   * open does not outlive the account behind it. Absent for the public wall, which has no account.
   */
  readonly member?: UserId
  /**
   * Who is listening: the public wall (the default, so a caller that says nothing never leaks) or
   * the moderation console. A signal reserved to the console (`signalAudience.ts`) is neither
   * written live nor replayed on `Last-Event-ID` to a public listener.
   */
  readonly audience?: SignalAudience
  /**
   * Called **once**, at the first beat that finds the stream still served: it has been open for a
   * whole heartbeat (fifteen seconds), so it is a screen and not a missed click (spec 38, the
   * checklist's "Ouvrir le mur sur un écran"). Given for the public wall only. A failure is the
   * caller's to absorb: it must never end a stream.
   */
  readonly onHeld?: () => void
}

/**
 * Opens the stream (reached through {@link StreamHub.openStream}). The public wall channel and the
 * moderator channel share exactly one implementation —
 * the authorization difference is decided by the middleware in front, never here.
 *
 * Returns the teardown on success, and the reason on failure — **having written
 * nothing at all** in that case, so the caller can still choose a status. The order of
 * the first two statements is the whole point: subscribe, then write the headers. Once
 * `200` and `text/event-stream` have gone out there is no way left to say no, and the
 * client will sit on a connection that can never carry a frame.
 */
const openStreamIn = (
  state: HubState,
  {
    deps,
    logger,
    eventId,
    lastEventId,
    res,
    suspension = 'ends',
    member,
    audience = 'public',
    onHeld,
  }: StreamOptions,
): Result<Unsubscribe, DomainError> => {
  let closed = false
  const channel = acquireChannel(state, eventId)

  const subscription = deps.bus.subscribe(eventId, (domainEvent, delivery) => {
    if (closed || res.writableEnded) return
    // The highlight reel is the host's alone (spec 08): this channel goes to every guest of the
    // event, and the panel that shows a montage's progress polls instead. Not even the name of
    // the fact is sent.
    if (domainEvent.type.startsWith('reel.')) return
    const signal = channel.log.record(delivery.sequence, domainEvent.type)
    if (canReceiveSignal(signal.type, audience)) writeSignal(res, signal)
  })

  if (!subscription.ok) {
    releaseChannel(state, eventId)
    logger.warn('stream refused, the event is at its subscriber limit', { eventId })
    return err(subscription.error)
  }

  // Nothing can have been written above: the bus delivers synchronously and there is no
  // await between subscribing and this line, so no publish can interleave.
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  })
  // Send the headers now rather than with the first frame: a client waits for them
  // before reporting the connection open, and the first photo may be minutes away.
  res.flushHeaders()
  // From here the connection is live and holds a resource for hours by design — exactly
  // what `StreamHub.drain` has to find and end at shutdown.
  state.openConnections.add(res)

  for (const missed of channel.log.since(parseLastEventId(lastEventId))) {
    if (canReceiveSignal(missed.type, audience)) writeSignal(res, missed)
  }

  // A comment frame straight away, so a client behind a buffering proxy learns
  // immediately that bytes flow.
  res.write(`: connected\n\n`)

  // **An open stream is authorised again at every beat** (G2-14; the plan's A-22). Nothing about
  // a connection that was opened at 19:00 says it may still be open at 23:00: the client may have
  // been suspended, or the event purged. So the beat asks first, and a stream that is no longer
  // served is told to wait and ended, which is "at most one beat" (fifteen seconds) after the
  // operator pressed the button. A read that fails is logged and leaves the stream as it was:
  // a database blip must not blank every projector on the box.
  const stillServed = async (): Promise<boolean> => {
    const current = await deps.events.findById(eventId)
    if (current === null || current.isTakenDown()) return false
    // The public wall asks what opened it, so an event the host has since archived, or whose
    // client has been suspended, ends the stream: a stream opened while the event was live used to
    // stay open after it was archived and keep its slot of the per-client cap. A moderation feed
    // (`'serves'`) reads through a suspension and an archive alike: its members still moderate.
    // The rehearsal's wall (a draft, in preparation mode) is served too, and ends when the event leaves
    // it: it goes `live` (then `servesPublicWall` holds) or is archived (neither does), and when the rehearsal
    // ends (a draft's wall is served only while one is open).
    if (
      suspension === 'ends' &&
      !(
        current.servesPublicWall() ||
        (current.servesWallPreparation() && (await rehearsalIsOpen(deps, current.id)))
      )
    ) {
      return false
    }
    // `roleFor` is null for a disabled account and for one that is gone: the same read every request makes.
    return member === undefined || (await deps.memberships.roleFor(eventId, member)) !== null
  }

  let held = false
  const beat = async (): Promise<void> => {
    if (closed || res.writableEnded) return
    // A read that fails leaves the stream as it was, `: keep-alive` included: a database blip must
    // not read, to a projector's silence watchdog, as a pipe that stopped delivering.
    const served = await stillServed().catch((error: unknown) => {
      logger.warn('a stream could not be re-checked at its heartbeat', {
        eventId,
        error: error instanceof Error ? error.message : String(error),
      })
      return true
    })
    if (closed || res.writableEnded) return
    if (!served) {
      res.write(`retry: ${UNSERVED_RETRY_MS}\n\n`)
      res.end()
      return
    }
    // One block, two jobs. (It is also written when the re-check above failed to answer.) The comment line is invisible to every client handler and is
    // what keeps a proxy from closing an idle connection; the named frame carries no
    // `id:`, so it moves no cursor, and is the only thing that lets a client tell a
    // quiet evening from a pipe that has stopped delivering.
    res.write(`: keep-alive\nevent: ${HEARTBEAT_EVENT}\ndata: {}\n\n`)
    if (!held) {
      held = true
      onHeld?.()
    }
  }

  const heartbeat = setInterval(() => {
    void beat()
  }, HEARTBEAT_MS)

  // Must not hold the process open during a graceful shutdown.
  heartbeat.unref()

  const cleanup = (): void => {
    if (closed) return
    closed = true
    clearInterval(heartbeat)
    subscription.value()
    releaseChannel(state, eventId)
    state.openConnections.delete(res)
    if (audience === 'public') {
      const left = (state.wallScreens.get(eventId) ?? 0) - 1
      if (left > 0) state.wallScreens.set(eventId, left)
      else state.wallScreens.delete(eventId)
    }
  }

  // Counted last, next to the `close` listener that undoes it: nothing between can throw and leak it.
  if (audience === 'public')
    state.wallScreens.set(eventId, (state.wallScreens.get(eventId) ?? 0) + 1)
  res.on('close', cleanup)
  res.on('error', (error: unknown) => {
    logger.debug('stream closed with an error', {
      eventId,
      error: error instanceof Error ? error.message : String(error),
    })
    cleanup()
  })

  return ok(cleanup)
}

/** What a drained connection tells the client to wait before its next reconnect. */
const DRAIN_RETRY_MS = 2000

/**
 * Ends every open SSE connection, for a graceful shutdown (docs/ARCHITECTURE.md).
 *
 * `server.close()`'s callback **never fires** while a connection like this stays open —
 * an SSE response is, by design, never finished on its own (CLAUDE.md §9 trap 3 is the
 * same stream staying open on purpose; this is the other end of that design, at
 * shutdown). A bare `retry:` field, with no `data:`, moves the client's own reconnect
 * timer without dispatching an event to it — so a projector mid-stream learns to come
 * back in two seconds rather than seeing anything change on screen. `res.end()` then
 * triggers each response's own `close` listener, which runs the ordinary `cleanup()`
 * above, so the channel and the bus subscription are released exactly as they are on
 * any other disconnect.
 */
const drainIn = (state: HubState): void => {
  for (const res of state.openConnections) {
    if (res.writableEnded) continue
    res.write(`retry: ${DRAIN_RETRY_MS}\n\n`)
    res.end()
  }
}

/**
 * One server's SSE streams: opening one, and ending them all at shutdown.
 *
 * Exported as a type so a test can drive `openStream` without a route, and so the two channels
 * (the public wall and the moderation console) share exactly one implementation: the authorization
 * difference is decided by the middleware in front, never here.
 */
export interface StreamHub extends WallScreens {
  /**
   * Opens the stream. Returns the teardown on success, and the reason on failure, **having written
   * nothing at all** in that case, so the caller can still choose a status.
   */
  openStream(options: StreamOptions): Result<Unsubscribe, DomainError>
  /**
   * Opens a guest's feed stream (ADR 0026): one bus subscription per event shared by every phone.
   * Same contract as {@link openStream}: the reason on failure, **having written nothing**.
   */
  openGuestStream(options: GuestStreamOptions): Result<Unsubscribe, DomainError>
  /** Ends every open connection of this hub, for a graceful shutdown. */
  drain(): void
  /**
   * A plain read for the operator's server monitor (spec 44): how many streams are open now, whatever
   * their channel, how many of them are public wall screens, and those event by event. Takes nothing and
   * changes nothing.
   */
  inUse(): LiveLoad['streams']
}

export const createStreamHub = ({
  guestStreamsPerEvent = GUEST_STREAMS_PER_EVENT,
}: { readonly guestStreamsPerEvent?: number } = {}): StreamHub => {
  const state: HubState = {
    channels: new Map(),
    openConnections: new Set(),
    wallScreens: new Map(),
    guestFeeds: createGuestFeedState(),
  }
  return {
    openStream: (options) => openStreamIn(state, options),
    openGuestStream: (options) =>
      openGuestFeedIn(state.guestFeeds, state.openConnections, guestStreamsPerEvent, options),
    drain: () => drainIn(state),
    count: (eventId) => state.wallScreens.get(eventId) ?? 0,
    inUse: () => ({
      open: state.openConnections.size,
      wallScreens: [...state.wallScreens.values()].reduce((sum, count) => sum + count, 0),
      walls: [...state.wallScreens].map(([eventId, screens]) => ({ eventId, screens })),
    }),
  }
}

/**
 * How long a refused client is asked to wait.
 *
 * Long enough that two hundred rejected connections do not become two hundred
 * connections a second, short enough that a projector rejoins within a song once the
 * screens that were hogging the channel have gone.
 */
const RETRY_AFTER_SECONDS = String(STREAM_RETRY_AFTER_SECONDS)

/**
 * Opens the channel for the event the middleware in front resolved.
 *
 * One handler for both channels, because the frames are identical and the only
 * difference is the authorization decision mounted ahead of it — writing it twice is how
 * the two would drift.
 *
 * An absent event is unreachable behind `resolvePublicEvent` or `requireCapability`: a route that
 * ever loses its authorization decision gets the one wiring answer of `middleware/scope.ts`
 * (an opaque 500), like every other route. Exported so the guard can be exercised without
 * a route in front of it.
 *
 * The `503` is the other half: a stream that cannot be opened is refused as a request,
 * not accepted as a connection that carries nothing. `503` rather than the `500` the
 * error's kind maps to, for the same reason `/api/ready` answers `503` — this is a
 * correct answer about a temporary state, and the client's own backoff is built for it.
 */
export const streamHandler =
  (
    deps: HttpDeps,
    hub: StreamHub,
    channel: 'wall' | 'moderation' = 'wall',
    onWallHeld?: (eventId: EventId) => Promise<void>,
  ): RequestHandler =>
  (req, res) => {
    const event = publicEventOf(req)

    const opened = hub.openStream({
      deps,
      logger: req.context.logger,
      eventId: event.id,
      lastEventId: req.get('last-event-id'),
      res,
      suspension: channel === 'moderation' ? 'serves' : 'ends',
      audience: channel === 'moderation' ? 'moderation' : 'public',
      ...(channel === 'wall' && onWallHeld !== undefined
        ? {
            onHeld: () => {
              onWallHeld(event.id).catch((error: unknown) => {
                req.context.logger.warn('the wall seen could not be recorded', {
                  eventId: event.id,
                  error: error instanceof Error ? error.message : String(error),
                })
              })
            },
          }
        : {}),
      ...(channel === 'moderation' && req.context.user !== undefined
        ? { member: req.context.user.userId }
        : {}),
    })

    if (opened.ok) return

    res.setHeader('Retry-After', RETRY_AFTER_SECONDS)
    sendErrorAt(res, 503, opened.error)
  }

/**
 * The guests' feed channel (ADR 0026), for the event and the guest the middleware in front resolved.
 * The refusal is the stream's: `503` with a `Retry-After`, **before any header**.
 */
export const guestFeedStreamHandler =
  (deps: HttpDeps, hub: StreamHub): RequestHandler =>
  (req, res) => {
    const { event } = guestScopeOf(req)
    const opened = hub.openGuestStream({
      deps,
      logger: req.context.logger,
      eventId: event.id,
      lastEventId: req.get('last-event-id'),
      res,
    })
    if (opened.ok) return
    res.setHeader('Retry-After', RETRY_AFTER_SECONDS)
    sendErrorAt(res, 503, opened.error)
  }

export const streamRoutes = (
  deps: HttpDeps,
  hub: StreamHub,
  onWallHeld?: (eventId: EventId) => Promise<void>,
): Router => {
  const router = Router()

  /**
   * These are the only two routes that hold a resource for hours rather than
   * milliseconds — a socket, an interval and a set entry each — so they are limited by
   * how many are *open at once* per client, which is the quantity that runs out. A
   * requests-per-minute limiter would let one client hold two hundred connections
   * forever as long as it opened them slowly.
   */
  const connections = streamConnectionLimiter({
    perClient: deps.config.realtime.maxStreamsPerClient,
    total: deps.config.realtime.maxStreamsTotal,
  })

  const guestFeedLimiter = guestFeedStreamLimiter()

  /** The wall's channel. Public, for an event that serves its wall. */
  router.get(
    '/events/:eventSlug/stream',
    connections,
    resolvePublicEvent(deps, { suspended: 'hidden', preparation: true }),
    streamHandler(deps, hub, 'wall', onWallHeld),
  )

  /** The moderation console's channel. Same frames, moderator authorization. */
  router.get(
    '/events/:eventSlug/moderation/stream',
    connections,
    requireCapability('moderate', deps),
    streamHandler(deps, hub, 'moderation'),
  )

  /**
   * The guests' feed channel (ADR 0026). Behind the guest cookie, so a stranger holding the join code
   * cannot keep sockets open, and limited per **guest**, not per address: a room shares one. Its
   * counters are its own, so the phones cannot fill the wall's places. A revoked guest is refused
   * (the manual refresh stays).
   */
  router.get(
    '/events/:eventSlug/feed/stream',
    resolvePublicEvent(deps, { suspended: 'hidden' }),
    requireGuest(deps),
    guestFeedLimiter,
    guestFeedStreamHandler(deps, hub),
  )

  return router
}
