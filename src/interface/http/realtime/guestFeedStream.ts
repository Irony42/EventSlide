import type { Response } from 'express'
import type { Unsubscribe } from '../../../application/ports/eventBus'
import type { Logger } from '../../../application/ports/logger'
import { isRevealed } from '../../../domain/events/eventRevealSettings'
import { DomainError } from '../../../domain/shared/errors'
import type { EventId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import { canReceiveSignal } from '../../../domain/shared/signalAudience'
import { rehearsalIsOpen } from '../middleware/authz'
import type { HttpDeps } from '../types'
import { HEARTBEAT_EVENT, HEARTBEAT_MS, REPLAY_BUFFER, UNSERVED_RETRY_MS } from './streamTiming'

/**
 * The guests' feed stream: `GET /api/events/:slug/feed/stream` (ADR 0026).
 *
 * The phones of a room do not share the wall's channel (`streamRoutes.ts`). That one is capped per
 * **address** (`MAX_STREAMS_PER_CLIENT`), and a room behind one venue Wi-Fi has one address: the
 * guests would be refused and, worse, would use the projector's places. Every connection of it also
 * takes one of the bus's 200 subscriber slots of the event. This channel is the other shape:
 *
 * - **One bus subscription per event**, however many phones: the guests of an event share a channel,
 *   a replay ring, one heartbeat and one check of the evening, so they cost the bus one slot.
 * - **A closed allow-list** (`GUEST_FEED_SIGNALS`): a fact is heard by a guest only if someone listed
 *   it. `photo.uploaded` is not, so a guest never learns that something waits in moderation.
 * - **One collapsed frame**, `feed.changed`, without photo, count or author. The phone re-reads
 *   `GET /wall`, the only source of data, which applies the reveal gate itself (ADR 0013).
 * - **The reveal gate, again, on the signal.** Facts about photos are coalesced over
 *   {@link COALESCE_MS} and **dropped** while the evening is held, so a disposable-camera evening
 *   gives no frame at all, hence nothing to count or to time. The state is read at **every** flush
 *   (one `findById` per event per window), never cached: a host who moves the hour must not meet a
 *   stale answer that leaks. The ring only ever holds frames that were allowed to leave.
 */

/** How long photo facts are gathered into one frame: twelve approvals at once give one frame. */
export const COALESCE_MS = 250

/** How long a failed read of the event waits before the gathered facts are judged again. */
const RETRY_FLUSH_MS = 1000

/** The per-event ceiling of guest connections (a constant: ADR 0026). */
export const GUEST_STREAMS_PER_EVENT = 600

/** Facts that say something about the photos: they obey the reveal gate. */
const PHOTO_FACTS: readonly string[] = [
  'photo.moderated',
  'photo.deleted',
  'photo.captionChanged',
  'guest.erased',
]

interface Pending {
  /** Bus sequence of the last fact of the window about photos (0: none). */
  photoSequence: number
  /** Bus sequence of the last fact of the window that is not about photos (0: none). */
  openSequence: number
}

interface GuestChannel {
  readonly connections: Set<Response>
  /** Ids of the frames that went out, newest last: what a reconnecting phone is replayed. */
  readonly ring: number[]
  /** Releases the bus subscription and the timers, and forgets the channel. */
  readonly teardown: () => void
}

/** Every guest channel of one hub, keyed by event: an entry exists while a phone is connected. */
export type GuestFeedState = Map<EventId, GuestChannel>

export const createGuestFeedState = (): GuestFeedState => new Map()

export interface GuestStreamOptions {
  readonly deps: HttpDeps
  readonly logger: Logger
  readonly eventId: EventId
  readonly lastEventId: string | undefined
  readonly res: Response
}

const parseLastEventId = (raw: string | undefined): number => {
  if (raw === undefined) return 0
  const parsed = Number.parseInt(raw, 10)
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : 0
}

const writeFrame = (res: Response, id: number): void => {
  res.write(`id: ${id}\nevent: change\ndata: ${JSON.stringify({ type: 'feed.changed' })}\n\n`)
}

const emptyPending = (): Pending => ({ photoSequence: 0, openSequence: 0 })

/** What the event is now, for the flush and the beat: `null` when it is gone or taken down. */
const servedEventOf = async (deps: HttpDeps, eventId: EventId) => {
  const current = await deps.events.findById(eventId)
  return current === null || current.isTakenDown() ? null : current
}

const buildChannel = (
  deps: HttpDeps,
  logger: Logger,
  eventId: EventId,
  state: GuestFeedState,
): Result<GuestChannel, DomainError> => {
  const connections = new Set<Response>()
  const ring: number[] = []
  let pending = emptyPending()
  let flushTimer: NodeJS.Timeout | undefined
  let closed = false

  const live = (): Response[] =>
    [...connections].filter((res) => !res.writableEnded && !res.destroyed)

  // Called once, by the last connection to leave: the timers it clears are the only ones that could
  // reach `flush` or `beat` afterwards, so neither starts with a `closed` check (the checks after an
  // `await` are the ones that can still meet a channel that went in the meantime).
  const teardown = (): void => {
    closed = true
    clearInterval(heartbeat)
    if (flushTimer !== undefined) clearTimeout(flushTimer)
    flushTimer = undefined
    unsubscribe()
    state.delete(eventId)
  }

  const armFlush = (afterMs: number): void => {
    if (flushTimer !== undefined) return
    flushTimer = setTimeout(() => {
      flushTimer = undefined
      void flush()
    }, afterMs)
    flushTimer.unref()
  }

  const flush = async (): Promise<void> => {
    const gathered = pending
    pending = emptyPending()
    let current
    try {
      current = await servedEventOf(deps, eventId)
    } catch (error) {
      // The gate cannot be judged, so nothing goes out: failing open would leak a held evening.
      // The facts are kept and judged again shortly, because a lost one would leave phones stale.
      logger.warn('a guest feed could not read its event, trying again', {
        eventId,
        error: error instanceof Error ? error.message : String(error),
      })
      pending = {
        photoSequence: Math.max(pending.photoSequence, gathered.photoSequence),
        openSequence: Math.max(pending.openSequence, gathered.openSequence),
      }
      armFlush(RETRY_FLUSH_MS)
      return
    }
    if (closed || current === null) return

    // ADR 0013, point 7, on the signal: while the evening is held a photo fact reaches no phone, not
    // even as a frame, so the room cannot learn from the stream what the wall hides. A fact that is not
    // about photos (the hour moved, the evening closed) carries nothing the wall hides and still goes.
    const held = !isRevealed(current.settings.reveal, deps.clock.now())
    const sequence = held
      ? gathered.openSequence
      : Math.max(gathered.photoSequence, gathered.openSequence)
    if (sequence === 0) return

    ring.push(sequence)
    if (ring.length > REPLAY_BUFFER) ring.shift()
    for (const res of live()) writeFrame(res, sequence)
  }

  const subscription = deps.bus.subscribe(eventId, (domainEvent, delivery) => {
    if (!canReceiveSignal(domainEvent.type, 'guest')) return
    if (PHOTO_FACTS.includes(domainEvent.type)) pending.photoSequence = delivery.sequence
    else pending.openSequence = delivery.sequence
    armFlush(COALESCE_MS)
  })
  if (!subscription.ok) {
    logger.warn('guest feed refused, the event is at its subscriber limit', { eventId })
    return err(subscription.error)
  }
  const unsubscribe = subscription.value

  // One beat for the whole event: the check of the evening is made once, not once per phone.
  const heartbeat = setInterval(() => {
    void beat()
  }, HEARTBEAT_MS)
  heartbeat.unref()

  const beat = async (): Promise<void> => {
    const served = await (async () => {
      try {
        const current = await servedEventOf(deps, eventId)
        if (current === null) return false
        return (
          current.servesPublicWall() ||
          (current.servesWallPreparation() && (await rehearsalIsOpen(deps, current.id)))
        )
      } catch (error) {
        // A blip of the database must not end every phone of the room.
        logger.warn('a guest feed could not be re-checked at its heartbeat', {
          eventId,
          error: error instanceof Error ? error.message : String(error),
        })
        return true
      }
    })()
    if (closed) return
    if (!served) {
      for (const res of live()) {
        res.write(`retry: ${UNSERVED_RETRY_MS}\n\n`)
        res.end()
      }
      return
    }
    for (const res of live()) {
      res.write(`: keep-alive\nevent: ${HEARTBEAT_EVENT}\ndata: {}\n\n`)
    }
  }

  return ok({ connections, ring, teardown })
}

/**
 * Opens a guest's feed stream (reached through `StreamHub.openGuestStream`). Returns the teardown on
 * success, and the reason on failure **having written nothing**, so the caller can still choose a
 * status: the bus refused the subscription, or the event is at its ceiling of {@link maxPerEvent}.
 */
export const openGuestFeedIn = (
  state: GuestFeedState,
  openConnections: Set<Response>,
  maxPerEvent: number,
  { deps, logger, eventId, lastEventId, res }: GuestStreamOptions,
): Result<Unsubscribe, DomainError> => {
  // The phone hung up while the guest was being looked up: its `close` is already behind us, so a
  // channel joined now would keep a dead response (and, as the last one, its timers) for ever.
  if (res.destroyed) return ok(() => undefined)
  let channel = state.get(eventId)
  if (channel !== undefined && channel.connections.size >= maxPerEvent) {
    logger.warn('guest feed refused, the event is at its connection ceiling', { eventId })
    return err(DomainError.unexpected('service.notReady'))
  }
  if (channel === undefined) {
    const built = buildChannel(deps, logger, eventId, state)
    if (!built.ok) return built
    channel = built.value
    state.set(eventId, channel)
  }
  const joined = channel

  // Nothing can have been written above (no await since the subscription), so a refusal was free.
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  })
  res.flushHeaders()
  joined.connections.add(res)
  openConnections.add(res)

  // Replay: the phone that dropped learns once that the feed may have changed, under the newest id.
  const since = parseLastEventId(lastEventId)
  const missed = joined.ring.filter((id) => id > since)
  const newest = missed[missed.length - 1]
  if (newest !== undefined) writeFrame(res, newest)
  res.write(`: connected\n\n`)

  let released = false
  const cleanup = (): void => {
    if (released) return
    released = true
    joined.connections.delete(res)
    openConnections.delete(res)
    if (joined.connections.size === 0) joined.teardown()
  }
  res.on('close', cleanup)
  res.on('error', (error: unknown) => {
    logger.debug('guest feed closed with an error', {
      eventId,
      error: error instanceof Error ? error.message : String(error),
    })
    cleanup()
  })
  return ok(cleanup)
}
