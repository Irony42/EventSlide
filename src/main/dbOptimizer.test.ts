import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CapturingLogger } from '../application/testing/capturingLogger'
import { FakeClock } from '../application/testing/fakeClock'
import { createDbOptimizer, DB_OPTIMIZE_INTERVAL_MS } from './dbOptimizer'

/**
 * The daily `PRAGMA optimize` (review finding S3). `src/main` is outside the coverage
 * gates, so nothing else fails when this timer is missing, started at boot or left running
 * after `dispose()`.
 */
describe('createDbOptimizer', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const build = (optimize: () => void = () => undefined) => {
    const logger = new CapturingLogger()
    const optimizer = createDbOptimizer({ optimize, logger, clock: new FakeClock() })
    return { optimizer, logger }
  }

  it('runs once a day, and not before', async () => {
    const optimize = vi.fn()
    const { optimizer } = build(optimize)

    optimizer.start()
    await vi.advanceTimersByTimeAsync(DB_OPTIMIZE_INTERVAL_MS - 1)
    expect(optimize).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1)
    expect(optimize).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(DB_OPTIMIZE_INTERVAL_MS)
    expect(optimize).toHaveBeenCalledTimes(2)
    optimizer.stop()
  })

  it('is a day, stated in milliseconds rather than derived from the constant under test', () => {
    expect(DB_OPTIMIZE_INTERVAL_MS).toBe(86_400_000)
  })

  it('does not run at boot: statistics were just written by the last close', () => {
    const optimize = vi.fn()
    const { optimizer } = build(optimize)

    optimizer.start()

    expect(optimize).not.toHaveBeenCalled()
    optimizer.stop()
  })

  it('stops with dispose(): no pass after stop()', () => {
    const optimize = vi.fn()
    const { optimizer } = build(optimize)
    optimizer.start()

    optimizer.stop()
    vi.advanceTimersByTime(3 * DB_OPTIMIZE_INTERVAL_MS)

    expect(optimize).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('schedules a single timer however many times it is started', () => {
    const { optimizer } = build()

    optimizer.start()
    optimizer.start()

    expect(vi.getTimerCount()).toBe(1)
    optimizer.stop()
  })

  it('logs a pass that throws and keeps its schedule', async () => {
    const optimize = vi
      .fn<() => void>()
      .mockImplementationOnce(() => {
        throw new Error('database is locked')
      })
      .mockImplementation(() => undefined)
    const { optimizer, logger } = build(optimize)
    optimizer.start()

    await vi.advanceTimersByTimeAsync(DB_OPTIMIZE_INTERVAL_MS)
    await vi.advanceTimersByTimeAsync(DB_OPTIMIZE_INTERVAL_MS)

    expect(logger.find('sqlite optimize pass failed')?.context).toEqual({
      error: 'database is locked',
    })
    expect(optimize).toHaveBeenCalledTimes(2)
    optimizer.stop()
  })

  it('answers failed rather than rejecting when asked for a pass now', async () => {
    const { optimizer } = build(() => {
      throw new Error('boom')
    })

    await expect(optimizer.runOnce()).resolves.toMatchObject({ status: 'failed' })
  })
})
