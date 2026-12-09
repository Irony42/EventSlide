import type { Clock } from '../application/ports/clock'
import type { Logger } from '../application/ports/logger'
import { createGuardedJob, type JobOutcome } from './guardedJob'
import { createRepeater } from './repeater'

/**
 * The daily `PRAGMA optimize` of the long-lived connection.
 *
 * SQLite's advice for a connection that stays open for weeks is to run `PRAGMA optimize`
 * every so often as well as before closing it: a box that is never restarted would
 * otherwise plan every query on the statistics of the day it booted (or on none). The close
 * is `closeDatabase`'s; this is the timer, built like the other sweepers (a `Repeater` for
 * the unref'd, idempotent timer and a `createGuardedJob` for the overlap guard, the logged
 * failure and the duration), so it is stopped by `dispose()` and never rejects.
 *
 * **The first pass is one interval away**, like the retention sweep: statistics a restart
 * has just written on close do not need rewriting at boot, and boot is when the projector
 * is waiting. The work itself is `optimizeDatabase`: a no-op when nothing changed and a
 * bounded analysis when something did, so it is cheap on the request thread.
 */

export const DB_OPTIMIZE_INTERVAL_MS = 24 * 60 * 60 * 1000

export interface DbOptimizerDeps {
  /** One synchronous `PRAGMA optimize`. A function so a test needs no database. */
  readonly optimize: () => void
  readonly logger: Logger
  /** For the duration in the log line. Injected so that duration is assertable. */
  readonly clock: Clock
  readonly intervalMs?: number
}

export interface DbOptimizer {
  /** Idempotent. The first pass is one interval from now. */
  start(): void
  /** Idempotent. Stops the timer. */
  stop(): void
  /** One pass, now. Never rejects. */
  runOnce(): Promise<JobOutcome<void>>
}

export const createDbOptimizer = ({
  optimize,
  logger,
  clock,
  intervalMs = DB_OPTIMIZE_INTERVAL_MS,
}: DbOptimizerDeps): DbOptimizer => {
  const job = createGuardedJob<void>({
    logger,
    clock,
    // `optimize` throwing is the guard's to log, as `sqlite optimize failed`'s sibling
    // for a pass; the one in `optimizeDatabase` already swallows what SQLite raises.
    run: () => {
      optimize()
      return Promise.resolve()
    },
    onSkipped: () => logger.debug('sqlite optimize skipped, one is already running'),
    failedMessage: 'sqlite optimize pass failed',
    describe: (_report, durationMs) => logger.debug('sqlite optimize done', { durationMs }),
  })

  const repeater = createRepeater({ everyMs: intervalMs, tick: () => void job.runOnce() })

  return {
    runOnce: job.runOnce,

    start: () => {
      if (repeater.active) return
      repeater.start()
      logger.info('sqlite optimize scheduled', { intervalMs })
    },

    stop: () => repeater.stop(),
  }
}
