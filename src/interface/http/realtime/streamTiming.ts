/**
 * The timings the SSE channels share: the wall's and the console's (`streamRoutes.ts`) and the
 * guests' feed (`guestFeedStream.ts`). One place, so a phone's watchdog (`useEventStream`) sees the
 * same heartbeat from every channel.
 */

/** Comment frames keep proxies from closing an idle connection. */
export const HEARTBEAT_MS = 15_000

/**
 * The heartbeat's visible half: a named frame with no `id:`, so it moves no client cursor and is
 * the only thing that lets a client tell a quiet evening from a pipe that stopped delivering.
 */
export const HEARTBEAT_EVENT = 'ping'

/**
 * What a stream that is no longer served tells its client to wait: long, because what it will find
 * on reconnecting is the same 404 an unknown event answers.
 */
export const UNSERVED_RETRY_MS = 60_000

/**
 * How many recent signals to keep per event for `Last-Event-ID` replay.
 *
 * Small on purpose: a signal carries no data, so replaying "something changed" a few
 * extra times is harmless and the client refetches once. The buffer closes the gap
 * during a reconnect; it is not a durable log.
 *
 * Note what that implies: the log is appended when a signal is **delivered**, so
 * nothing is recorded for an event with no connected client. A projector that
 * disconnects while it is the only client therefore gets no replay when it comes back.
 * That is deliberate and harmless — the client refetches the wall on every (re)connect,
 * so replay is an optimisation that saves a redundant fetch during a brief drop, never
 * the mechanism by which state stays correct. Appending regardless of subscribers
 * would mean holding a buffer for every event the process has ever seen, for no gain.
 */
export const REPLAY_BUFFER = 64
