import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeClock } from '../application/testing/fakeClock'
import { CapturingLogger } from '../application/testing/capturingLogger'
import type { SweepTestSessions } from '../application/usecases/preparation/sweepTestSessions'
import { TEST_SWEEP_INTERVAL_MS } from '../domain/preparation/testSession'
import { createTestSessionSweeper } from './testSessionSweeper'

/**
 * The scheduling half of the rehearsal's erasure, driven from a test (spec 38). What the sweep erases is
 * its own test's business (`sweepTestSessions.test.ts`); this asserts what the composition root adds: a
 * pass at start-up that erases everything, a pass every minute that does not, and a boot that never fails.
 */

describe('the rehearsal sweeper', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  const setup = (sweep: SweepTestSessions) => {
    const logger = new CapturingLogger()
    const sweeper = createTestSessionSweeper({ sweep, logger, clock: new FakeClock() })
    return { sweeper, logger }
  }

  it('is a minute, as the ADR says: the worst delay is twenty minutes plus this one', () => {
    expect(TEST_SWEEP_INTERVAL_MS).toBe(60_000)
  })

  it('erases every rehearsal at start-up, open or not, and does not wait for the first interval', async () => {
    const sweep = vi.fn<SweepTestSessions>(async () => 0)
    const { sweeper } = setup(sweep)

    sweeper.start()
    await vi.advanceTimersByTimeAsync(0)

    expect(sweep).toHaveBeenCalledTimes(1)
    expect(sweep).toHaveBeenCalledWith({ everything: true })
    sweeper.stop()
  })

  it('then sweeps what has run out every minute, and only that', async () => {
    const sweep = vi.fn<SweepTestSessions>(async () => 0)
    const { sweeper } = setup(sweep)

    sweeper.start()
    await vi.advanceTimersByTimeAsync(TEST_SWEEP_INTERVAL_MS * 3)

    expect(sweep).toHaveBeenCalledTimes(4)
    expect(sweep.mock.calls.slice(1).every((call) => call[0] === undefined)).toBe(true)
    sweeper.stop()
  })

  it('is idempotent: starting twice does not run the start-up pass twice', async () => {
    const sweep = vi.fn<SweepTestSessions>(async () => 0)
    const { sweeper } = setup(sweep)

    sweeper.start()
    sweeper.start()
    await vi.advanceTimersByTimeAsync(0)

    expect(sweep).toHaveBeenCalledTimes(1)
    sweeper.stop()
  })

  it('stops sweeping once it is stopped', async () => {
    const sweep = vi.fn<SweepTestSessions>(async () => 0)
    const { sweeper } = setup(sweep)
    sweeper.start()
    await vi.advanceTimersByTimeAsync(0)

    sweeper.stop()
    await vi.advanceTimersByTimeAsync(TEST_SWEEP_INTERVAL_MS * 5)

    expect(sweep).toHaveBeenCalledTimes(1)
  })

  it('never fails the boot: a start-up pass that cannot read is logged, and the next minute retries', async () => {
    const sweep = vi
      .fn<SweepTestSessions>()
      .mockRejectedValueOnce(new Error('the database is locked'))
      .mockResolvedValue(0)
    const { sweeper, logger } = setup(sweep)

    sweeper.start()
    await vi.advanceTimersByTimeAsync(TEST_SWEEP_INTERVAL_MS)

    expect(logger.lines.some((line) => line.level === 'error')).toBe(true)
    expect(sweep).toHaveBeenCalledTimes(2)
    sweeper.stop()
  })

  it('says so when a pass erased something, and stays silent when there was nothing', async () => {
    const sweep = vi.fn<SweepTestSessions>(async () => 0).mockResolvedValueOnce(0)
    const { sweeper, logger } = setup(sweep)
    sweeper.start()
    await vi.advanceTimersByTimeAsync(0)
    expect(logger.lines.filter((line) => line.message.includes('erased'))).toHaveLength(0)

    sweep.mockResolvedValueOnce(2)
    await vi.advanceTimersByTimeAsync(TEST_SWEEP_INTERVAL_MS)

    expect(logger.lines.filter((line) => line.message.includes('erased'))).toHaveLength(1)
    sweeper.stop()
  })

  it('skips a pass while the previous one is still running, rather than overlapping it', async () => {
    const gate: { release: (() => void) | null } = { release: null }
    const sweep = vi.fn<SweepTestSessions>(
      () =>
        new Promise<number>((resolve) => {
          gate.release = () => resolve(0)
        }),
    )
    const { sweeper } = setup(sweep)

    const first = sweeper.runOnce()
    const second = await sweeper.runOnce()

    expect(second.status).toBe('skipped')
    gate.release?.()
    await first
  })
})
