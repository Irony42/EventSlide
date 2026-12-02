import type { Clock } from '../application/ports/clock'
import type { Logger } from '../application/ports/logger'
import type { SweepTestSessions } from '../application/usecases/preparation/sweepTestSessions'
import { TEST_SWEEP_INTERVAL_MS } from '../domain/preparation/testSession'
import { createGuardedJob, type JobOutcome } from './guardedJob'
import { createRepeater } from './repeater'

/**
 * The scheduler's half of the rehearsal's erasure (spec 38, ADR 0022, section 4.4): **every minute**, and
 * **once at start-up, immediately**.
 *
 * The first pass is not one interval away, unlike the other sweepers, and it erases **every** rehearsal
 * whether its session is open or not: a box that restarts holds no rehearsal of the previous run, and a
 * backup taken while a test photograph stood is erased by the first start-up after its restore. The
 * worst time a test photograph stays in the database is therefore its twenty minutes plus this one
 * tick. It never fails the boot: a pass that cannot read is logged and the next minute retries.
 */
export interface TestSessionSweeperDeps {
  readonly sweep: SweepTestSessions
  readonly logger: Logger
  readonly clock: Clock
  readonly intervalMs?: number
}

export type TestSessionSweepOutcome = JobOutcome<number>

export interface TestSessionSweeper {
  /** Idempotent. The first pass happens now; the next ones every interval. */
  start(): void
  /** Idempotent. Stops the timer; does not wait for a pass already in flight. */
  stop(): void
  /** One pass, now (expired sessions and leftovers). Never rejects. */
  runOnce(): Promise<TestSessionSweepOutcome>
}

export const createTestSessionSweeper = ({
  sweep,
  logger,
  clock,
  intervalMs = TEST_SWEEP_INTERVAL_MS,
}: TestSessionSweeperDeps): TestSessionSweeper => {
  const describe = (erased: number, durationMs: number): void => {
    // Info when something was erased (a rehearsal that ran out is worth one line); nothing at all
    // otherwise: this runs every minute, and "nothing to erase" is not news.
    if (erased > 0) logger.info('rehearsal sweep erased rehearsals', { erased, durationMs })
  }

  const job = createGuardedJob({
    logger,
    clock,
    run: () => sweep(),
    describe,
    onSkipped: () => logger.warn('rehearsal sweep skipped, the previous one is still running'),
    failedMessage: 'rehearsal sweep failed',
  })

  const repeater = createRepeater({ everyMs: intervalMs, tick: () => void job.runOnce() })

  return {
    runOnce: job.runOnce,

    start: () => {
      if (repeater.active) return

      // At start-up, every rehearsal goes, open or not. Never rejects: the boot goes on.
      sweep({ everything: true })
        .then((erased) => describe(erased, 0))
        .catch((error: unknown) => {
          logger.error('rehearsal sweep at start-up failed', {
            error: error instanceof Error ? error.message : String(error),
          })
        })

      repeater.start()
      logger.info('rehearsal sweep scheduled', { intervalMs })
    },

    stop: () => {
      repeater.stop()
    },
  }
}
