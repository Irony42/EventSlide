import type { Logger } from '../application/ports/logger'
import type { Container } from './container'
import { setBackgroundTimeout } from '../infrastructure/time/backgroundTimers'

/**
 * Graceful shutdown, split out of `index.ts` so its ordering can be called directly
 * from a test with fakes.
 *
 * `index.ts` has a top-level side effect — it calls `bootstrap()` the moment the module
 * loads — so nothing can `import` it without starting the real server. The ordering this
 * module implements is the actual acceptance criterion behind P4-06's "graceful
 * shutdown": flip readiness, drain SSE, *then* let the server stop accepting
 * connections (docs/ARCHITECTURE.md "Graceful shutdown"). A rule stated only in that
 * comment, with no test that fails when the order breaks, is exactly the defect
 * `.claude/skills/eventslide-mutation/` calls out — so the steps are a small function
 * taking its collaborators as arguments instead of reading `process` and a module-level
 * `Server`/`Container` directly.
 *
 * 1.0 registered `process.on('exit')` with an async `db.close()`, which never
 * completed — so the WAL was never checkpointed and a host copying the `.sqlite` file
 * after the party got one missing everything still in `-wal`.
 */

const defaultGrace = 15_000
/** How long the shutdown waits for the guests' receipts in flight before the database closes (spec 45). */
const defaultMailGrace = 5_000

/** The one piece of `http.Server` this module touches, so a test can fake it. */
export interface ShutdownServer {
  close(callback: (error?: Error) => void): void
}

export interface ShutdownDeps {
  readonly server: ShutdownServer
  readonly container: Pick<Container, 'logger' | 'readiness' | 'dispose'> & {
    /**
     * How many photograph requests wait at the processing gate. Read once, when the grace has
     * elapsed, to say what the forced exit cut. Absent counts as none.
     */
    readonly photoQueueDepth?: () => number
    /**
     * Settles the guests' receipts in flight (spec 45): a mail whose ledger row is claimed but not confirmed
     * must not be cut by the database closing. Absent settles at once.
     */
    readonly mailIdle?: () => Promise<void>
  }
  /** Milliseconds the shutdown waits for `mailIdle` before closing anyway. Defaults to 5s. */
  readonly mailGrace?: number
  /** Milliseconds before the backstop forces an exit. Defaults to 15s. */
  readonly grace?: number
  /** Defaults to `process.exit`. Overridden in tests so nothing actually exits. */
  readonly exit?: (code: number) => void
  /**
   * Ends the box's open SSE streams: `container.streamHub.drain`. A fake in tests, so no real
   * connection is needed.
   */
  readonly drainStreams: () => void
}

/**
 * Builds the SIGTERM/SIGINT handler. Returns a plain function instead of registering it,
 * so the ordering it implements — readiness, then drain, then `server.close()` — is
 * something a test can call directly and observe, rather than something only a real
 * signal and a real exit code could confirm.
 */
export const createShutdownHandler = (deps: ShutdownDeps): ((signal: string) => void) => {
  const grace = deps.grace ?? defaultGrace
  const mailGrace = deps.mailGrace ?? defaultMailGrace
  const exit = deps.exit ?? ((code: number): void => process.exit(code))
  const drainStreams = deps.drainStreams
  let shuttingDown = false

  /** A receipt in flight is given a few seconds to finish; a stuck relay does not hold the stop. */
  const settleMail = async (idle: () => Promise<void>): Promise<void> => {
    let timer: NodeJS.Timeout | undefined
    const late = new Promise<void>((resolve) => {
      timer = setBackgroundTimeout(resolve, mailGrace)
    })
    try {
      await Promise.race([idle().catch(() => undefined), late])
    } finally {
      clearTimeout(timer)
    }
  }

  return (signal: string): void => {
    if (shuttingDown) {
      // A second Ctrl-C means the operator has stopped waiting.
      deps.container.logger.warn('second signal received, exiting immediately', { signal })
      exit(1)
      return
    }
    shuttingDown = true
    deps.container.logger.info('shutting down', { signal })

    // First of all, so an orchestrator stops sending new traffic before anything else
    // here changes — docs/ARCHITECTURE.md "Graceful shutdown".
    deps.container.readiness.markShuttingDown()

    // Every open SSE connection is told to reconnect, then ended. Without this,
    // `server.close()`'s callback below never fires: an SSE response is by design never
    // finished on its own (CLAUDE.md §9 trap 3), so a projector holding an eight-hour
    // stream would keep a "graceful" shutdown hanging for the full grace period, every
    // time, instead of only when the backstop below is actually needed.
    drainStreams()

    // Stop accepting new connections, then let in-flight requests finish. An upload
    // that has already been re-encoded but not yet written would otherwise be lost.
    deps.server.close(() => {
      void (async () => {
        try {
          // Not awaited when nothing is wired: the dispose below then follows the close at once.
          if (deps.container.mailIdle !== undefined) await settleMail(deps.container.mailIdle)
          await deps.container.dispose()
          deps.container.logger.info('shutdown complete')
          exit(0)
        } catch (error) {
          deps.container.logger.error('shutdown failed', {
            error: error instanceof Error ? error.message : String(error),
          })
          exit(1)
        }
      })()
    })

    // The backstop: an SSE stream is open for hours by design and will not close on
    // its own, so waiting for every connection would mean never exiting.
    setBackgroundTimeout(() => {
      // Exit 0 on purpose, even though a stream was cut: the signal asked for a stop and the stop
      // happened, and a non-zero code would make an orchestrator treat a routine `docker stop`
      // of a box with an open projector as a crash. The warning below is the record.
      deps.container.logger.warn('shutdown grace elapsed, forcing exit')
      // Photographs staged on disk and still waiting for a turn at the gate are lost with the
      // process (a boot empties the staging directory): the one place that count can be told.
      const waiting = deps.container.photoQueueDepth?.() ?? 0
      if (waiting > 0) {
        deps.container.logger.warn(
          'photo requests were still waiting at the gate, cut by the forced exit',
          {
            waiting,
          },
        )
      }
      void deps.container.dispose().finally(() => exit(0))
    }, grace)
  }
}

/**
 * What a reason or an error looks like in a log line, without ever throwing: a rejection can
 * carry anything, including an object whose own `toString` throws.
 */
const describeFault = (fault: unknown): { error: string; stack: string | undefined } => {
  try {
    if (fault instanceof Error) return { error: fault.message, stack: fault.stack }
    return { error: String(fault), stack: undefined }
  } catch {
    return { error: '[unprintable value]', stack: undefined }
  }
}

export interface ProcessFaultDeps {
  readonly logger: Pick<Logger, 'error'>
  /** Defaults to `process.exit`. Overridden in tests so nothing actually exits. */
  readonly exit?: (code: number) => void
  /**
   * Where a line goes when the logger itself throws, so it is not lost. Defaults to
   * `console.error`. Its own failure is swallowed: nothing here may throw.
   */
  readonly fallback?: (line: string) => void
}

export interface ProcessFaultHandlers {
  /** A bug in an unknown state: logged, then the process exits 1 and the container restarts. */
  uncaughtException(error: unknown): void
  /** A promise nobody awaited rejected: logged at error level and counted; the process keeps running. */
  unhandledRejection(reason: unknown): void
  /** How many unhandled rejections this process has seen. */
  readonly rejections: number
}

/**
 * The handlers for `uncaughtException` and `unhandledRejection`, as a pure factory like
 * `createShutdownHandler` so both can be called from a test with a fake logger and exit.
 *
 * **An unhandled rejection no longer exits.** A rejected promise that nobody awaited (a
 * background job, a fire-and-forget notification) used to cut every live wall and lose the
 * uploads in flight, for a fault that left the process perfectly able to serve. The line it
 * logs is at error level on purpose: the box's alert script counts `"level":"error"` lines in
 * the container log and alerts above five in twenty minutes, so the log line is the alert
 * path. The count is in the line (`count`); there is no metrics endpoint to put it on.
 *
 * **An uncaught exception still exits**: it is a bug, the process may be in an unknown state,
 * and a restart is the safe answer.
 *
 * **Neither handler can throw.** A throw from here is itself an uncaught exception, which
 * would call the handler again. A logger that fails (a closed stdout) falls back to
 * `fallback`, and a failure there is swallowed. The exit of an uncaught exception happens
 * whatever the logger did.
 */
export const createProcessFaultHandlers = (deps: ProcessFaultDeps): ProcessFaultHandlers => {
  const exit = deps.exit ?? ((code: number): void => process.exit(code))
  const fallback =
    deps.fallback ??
    ((line: string): void => {
      console.error(line)
    })
  let rejections = 0

  const report = (message: string, fault: unknown, extra: Record<string, unknown> = {}): void => {
    const { error, stack } = describeFault(fault)
    try {
      deps.logger.error(message, { error, stack, ...extra })
    } catch {
      try {
        fallback(JSON.stringify({ level: 'error', message, error, stack, ...extra }))
      } catch {
        // Nothing left to tell. Not throwing is the only rule that still applies.
      }
    }
  }

  return {
    uncaughtException: (error) => {
      try {
        report('uncaught exception', error)
      } finally {
        exit(1)
      }
    },
    unhandledRejection: (reason) => {
      rejections += 1
      report('unhandled rejection', reason, { count: rejections })
    },
    get rejections(): number {
      return rejections
    },
  }
}

/** Wires the handler built above to the process's actual signals. */
export const installShutdown = (server: ShutdownServer, container: Container): void => {
  const shutdown = createShutdownHandler({
    server,
    container,
    drainStreams: () => container.streamHub.drain(),
  })

  process.on('SIGTERM', () => shutdown('SIGTERM'))
  process.on('SIGINT', () => shutdown('SIGINT'))

  // Installed after the server is listening (index.ts), so a failed boot is not affected:
  // `bootstrap()`'s own rejection is caught there and exits 1, and anything earlier meets
  // Node's default, which also exits non-zero.
  const faults = createProcessFaultHandlers({ logger: container.logger })
  process.on('uncaughtException', (error) => faults.uncaughtException(error))
  process.on('unhandledRejection', (reason) => faults.unhandledRejection(reason))
}
