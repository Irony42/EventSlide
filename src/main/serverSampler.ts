import type { Clock } from '../application/ports/clock'
import type { Logger } from '../application/ports/logger'
import { createGuardedJob, type JobOutcome } from './guardedJob'
import { createRepeater } from './repeater'

/**
 * The minute timer of the operator's server monitor (spec 44, sections 3.5 and 3.6): once a minute it
 * takes one sample of the box (`recordServerSample`) into the 24-hour ring and, on the first sample of a
 * UTC day, writes the day's disk reading.
 *
 * Built like the other sweepers: a `Repeater` for the unref'd, idempotent timer and a `createGuardedJob`
 * for the overlap guard and the logged failure, so it is stopped by `dispose()` and never rejects.
 * **The first sample is taken at `start()`**, not a minute later: the curves and the day's reading should
 * not wait for a restart to settle. A sample that fails (a disk that cannot be read is not a failure,
 * it is a `null`) is logged and the next minute tries again.
 */

export const SERVER_SAMPLE_INTERVAL_MS = 60_000

export interface ServerSamplerDeps {
  readonly sample: () => Promise<void>
  readonly logger: Logger
  readonly clock: Clock
  readonly intervalMs?: number
}

export interface ServerSampler {
  /** Idempotent. Takes a sample now, then one every interval. */
  start(): void
  /** Idempotent. Stops the timer. */
  stop(): void
  /** One sample, now. Never rejects. */
  runOnce(): Promise<JobOutcome<void>>
}

export const createServerSampler = ({
  sample,
  logger,
  clock,
  intervalMs = SERVER_SAMPLE_INTERVAL_MS,
}: ServerSamplerDeps): ServerSampler => {
  const job = createGuardedJob<void>({
    logger,
    clock,
    run: sample,
    onSkipped: () => logger.debug('server sample skipped, one is already running'),
    failedMessage: 'server sample failed',
    describe: (_report, durationMs) => logger.debug('server sample taken', { durationMs }),
  })

  const repeater = createRepeater({ everyMs: intervalMs, tick: () => void job.runOnce() })

  return {
    runOnce: job.runOnce,

    start: () => {
      if (repeater.active) return
      repeater.start()
      void job.runOnce()
      logger.info('server monitor sampling scheduled', { intervalMs })
    },

    stop: () => repeater.stop(),
  }
}
