import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, isAbortError } from '../../../lib/http'
import {
  BUSY_FIRST_WAIT_MS,
  BUSY_LONGEST_WAIT_MS,
  BUSY_PATIENCE_MS,
  NO_BUSY_WAITS,
  busyWaitMs,
  pauseFor,
  type BusyWaits,
} from './busyWait'

const busy = (retryAfterSeconds?: unknown): ApiError =>
  new ApiError(429, 'upload.busy', retryAfterSeconds === undefined ? {} : { retryAfterSeconds })

/** The waits of a box that never frees up, from the first `429` until the queue gives up. */
const waitsUntilGivingUp = (cause: ApiError): number[] => {
  const waits: number[] = []
  let spent: BusyWaits = NO_BUSY_WAITS
  for (;;) {
    const wait = busyWaitMs(cause, spent)
    if (wait === null) return waits
    waits.push(wait)
    spent = { attempts: spent.attempts + 1, waitedMs: spent.waitedMs + wait }
  }
}

describe('busyWaitMs', () => {
  it('first waits what upload.busy asks for', () => {
    expect(busyWaitMs(busy(2), NO_BUSY_WAITS)).toBe(BUSY_FIRST_WAIT_MS)
  })

  it('doubles each wait, so a full box costs the guest few requests of their per-minute allowance', () => {
    expect(waitsUntilGivingUp(busy(2))).toEqual([
      2_000, 4_000, 8_000, 16_000, 30_000, 30_000, 30_000,
    ])
  })

  it('waits at least what the server asked, and the first rung when it named nothing usable', () => {
    expect(busyWaitMs(busy(10), NO_BUSY_WAITS)).toBe(10_000)
    expect(busyWaitMs(busy(), NO_BUSY_WAITS)).toBe(BUSY_FIRST_WAIT_MS)
    expect(busyWaitMs(busy('soon'), NO_BUSY_WAITS)).toBe(BUSY_FIRST_WAIT_MS)
    expect(busyWaitMs(busy(0), NO_BUSY_WAITS)).toBe(BUSY_FIRST_WAIT_MS)
  })

  it('never stands still longer than half a minute at a time, whatever the server asked', () => {
    expect(busyWaitMs(busy(60), NO_BUSY_WAITS)).toBe(BUSY_LONGEST_WAIT_MS)
    expect(busyWaitMs(busy(2), { attempts: 20, waitedMs: 0 })).toBe(BUSY_LONGEST_WAIT_MS)
  })

  it('gives up once the run has waited as long as a busy box deserves', () => {
    expect(busyWaitMs(busy(2), { attempts: 0, waitedMs: BUSY_PATIENCE_MS - 2_000 })).toBe(2_000)
    expect(busyWaitMs(busy(2), { attempts: 0, waitedMs: BUSY_PATIENCE_MS - 1_999 })).toBeNull()
    expect(waitsUntilGivingUp(busy(60)).reduce((sum, wait) => sum + wait, 0)).toBe(BUSY_PATIENCE_MS)
  })

  it('waits out no other failure: a refusal, a dropped connection, a server that could not answer', () => {
    expect(busyWaitMs(new ApiError(415, 'image.unsupportedFormat'), NO_BUSY_WAITS)).toBeNull()
    expect(busyWaitMs(ApiError.network(), NO_BUSY_WAITS)).toBeNull()
    expect(
      busyWaitMs(new ApiError(503, 'unknown', { retryAfterSeconds: 2 }), NO_BUSY_WAITS),
    ).toBeNull()
    expect(busyWaitMs(new Error('boom'), NO_BUSY_WAITS)).toBeNull()
  })
})

describe('pauseFor', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('resolves once the time has passed', async () => {
    vi.useFakeTimers()
    let done = false
    const pause = pauseFor(2_000, new AbortController().signal).then(() => {
      done = true
    })
    await vi.advanceTimersByTimeAsync(1_999)
    expect(done).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    await pause
    expect(done).toBe(true)
  })

  it('ends with an abort as soon as the photo is taken back', async () => {
    vi.useFakeTimers()
    const controller = new AbortController()
    const pause = pauseFor(30_000, controller.signal)
    controller.abort()
    const cause: unknown = await pause.catch((error: unknown) => error)
    expect(isAbortError(cause)).toBe(true)
  })

  it('does not wait at all when the photo was already taken back', async () => {
    const controller = new AbortController()
    controller.abort()
    const cause: unknown = await pauseFor(30_000, controller.signal).catch(
      (error: unknown) => error,
    )
    expect(isAbortError(cause)).toBe(true)
  })
})
