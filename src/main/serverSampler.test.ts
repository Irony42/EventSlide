import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CapturingLogger } from '../application/testing/capturingLogger'
import { FakeClock } from '../application/testing/fakeClock'
import { createServerSampler, SERVER_SAMPLE_INTERVAL_MS } from './serverSampler'

/** `src/main` is outside the coverage gates: this is what fails when the sampler is not wired right. */
describe('createServerSampler', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  const build = (sample: () => Promise<void>) => {
    const logger = new CapturingLogger()
    return { sampler: createServerSampler({ sample, logger, clock: new FakeClock() }), logger }
  }

  it('is a minute, stated in milliseconds', () => {
    expect(SERVER_SAMPLE_INTERVAL_MS).toBe(60_000)
  })

  it('takes a sample at start, then one every minute', async () => {
    const sample = vi.fn().mockResolvedValue(undefined)
    const { sampler } = build(sample)

    sampler.start()
    await vi.advanceTimersByTimeAsync(0)
    expect(sample).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(SERVER_SAMPLE_INTERVAL_MS)
    expect(sample).toHaveBeenCalledTimes(2)
    sampler.stop()
  })

  it('starts once however many times it is asked to', async () => {
    const sample = vi.fn().mockResolvedValue(undefined)
    const { sampler } = build(sample)
    sampler.start()
    sampler.start()
    await vi.advanceTimersByTimeAsync(0)
    expect(sample).toHaveBeenCalledTimes(1)
    sampler.stop()
  })

  it('stops with dispose(): no sample after stop()', async () => {
    const sample = vi.fn().mockResolvedValue(undefined)
    const { sampler } = build(sample)
    sampler.start()
    await vi.advanceTimersByTimeAsync(0)
    sampler.stop()
    await vi.advanceTimersByTimeAsync(SERVER_SAMPLE_INTERVAL_MS * 3)
    expect(sample).toHaveBeenCalledTimes(1)
  })

  it('logs a failed sample and keeps sampling', async () => {
    const sample = vi
      .fn()
      .mockRejectedValueOnce(new Error('statfs gave up'))
      .mockResolvedValue(undefined)
    const { sampler, logger } = build(sample)
    sampler.start()
    await vi.advanceTimersByTimeAsync(SERVER_SAMPLE_INTERVAL_MS)
    expect(sample).toHaveBeenCalledTimes(2)
    expect(logger.everything).toContain('server sample failed')
    sampler.stop()
  })
})
