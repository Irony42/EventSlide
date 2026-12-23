import type { Clock } from '../application/ports/clock'
import type { Logger } from '../application/ports/logger'
import type {
  BackfillAutoFocals,
  BackfillAutoFocalsReport,
} from '../application/usecases/photos/backfillAutoFocals'
import { createGuardedJob, type JobOutcome } from './guardedJob'
import { createRepeater } from './repeater'

/**
 * The timer of the point-of-interest backfill (spec 53, P2). The first pass is half a minute after start-up, so it
 * never slows it, and the next ones every ten minutes: they pick up what a busy box left and what an upload could not
 * compute. An installation with nothing left to find pays one indexed query a pass.
 */
export const AUTO_FOCAL_FIRST_DELAY_MS = 30_000
export const AUTO_FOCAL_INTERVAL_MS = 10 * 60 * 1000

export interface AutoFocalBackfillDeps {
  readonly backfill: BackfillAutoFocals
  readonly logger: Logger
  readonly clock: Clock
}

export interface AutoFocalBackfill {
  /** Idempotent. */
  start(): void
  /** Idempotent. Does not wait for a pass already in flight. */
  stop(): void
  /** One pass, now. Never rejects. */
  runOnce(): Promise<JobOutcome<BackfillAutoFocalsReport>>
}

export const createAutoFocalBackfill = ({
  backfill,
  logger,
  clock,
}: AutoFocalBackfillDeps): AutoFocalBackfill => {
  const job = createGuardedJob({
    logger,
    clock,
    run: backfill,
    describe: (report, durationMs) => {
      if (report.found > 0) {
        logger.info('photograph points of interest found', { ...report, durationMs })
      }
      // Debug: an unreadable photograph is retried every pass, and would fill the log.
      else if (report.unreadable > 0) {
        logger.debug('photographs without a point of interest', { ...report, durationMs })
      }
    },
    onSkipped: () => logger.debug('the point of interest pass is still running'),
    failedMessage: 'finding the photographs’ points of interest failed',
  })

  const repeater = createRepeater({
    everyMs: AUTO_FOCAL_INTERVAL_MS,
    firstDelayMs: AUTO_FOCAL_FIRST_DELAY_MS,
    tick: () => void job.runOnce(),
  })

  return {
    runOnce: job.runOnce,
    start: () => repeater.start(),
    stop: () => repeater.stop(),
  }
}
