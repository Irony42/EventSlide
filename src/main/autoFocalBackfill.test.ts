import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CapturingLogger } from '../application/testing/capturingLogger'
import { FakeClock } from '../application/testing/fakeClock'
import type { BackfillAutoFocalsReport } from '../application/usecases/photos/backfillAutoFocals'
import {
  AUTO_FOCAL_FIRST_DELAY_MS,
  AUTO_FOCAL_INTERVAL_MS,
  createAutoFocalBackfill,
} from './autoFocalBackfill'

const NOTHING: BackfillAutoFocalsReport = { found: 0, unreadable: 0, interrupted: false }

describe('the point of interest backfill’s timer (spec 53, P2)', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  const build = (report: BackfillAutoFocalsReport = NOTHING) => {
    const backfill = vi.fn(async () => report)
    const logger = new CapturingLogger()
    return {
      backfill,
      logger,
      job: createAutoFocalBackfill({ backfill, logger, clock: new FakeClock() }),
    }
  }

  it('waits after start-up, then passes again every interval until it is stopped', async () => {
    const { backfill, job } = build()

    job.start()
    job.start()
    await vi.advanceTimersByTimeAsync(AUTO_FOCAL_FIRST_DELAY_MS - 1)
    expect(backfill).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(backfill).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(AUTO_FOCAL_INTERVAL_MS)
    expect(backfill).toHaveBeenCalledTimes(2)
    job.stop()
    await vi.advanceTimersByTimeAsync(AUTO_FOCAL_INTERVAL_MS)
    expect(backfill).toHaveBeenCalledTimes(2)
  })

  it('says what a pass found, and nothing when there was nothing to do', async () => {
    const quiet = build()
    await quiet.job.runOnce()
    const busy = build({ found: 3, unreadable: 1, interrupted: false })
    await busy.job.runOnce()

    expect(quiet.logger.lines).toEqual([])
    expect(busy.logger.lines.map((line) => line.level)).toEqual(['info'])
  })
})
