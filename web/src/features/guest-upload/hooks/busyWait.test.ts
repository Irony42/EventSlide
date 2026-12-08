import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, isAbortError } from '../../../lib/http'
import {
  BUSY_FALLBACK_WAIT_MS,
  BUSY_LONGEST_WAIT_MS,
  BUSY_PATIENCE_MS,
  busyWaitMs,
  pauseFor,
} from './busyWait'

const busy = (retryAfterSeconds?: unknown): ApiError =>
  new ApiError(429, 'upload.busy', retryAfterSeconds === undefined ? {} : { retryAfterSeconds })

describe('busyWaitMs', () => {
  it('waits what the server asked for when every upload slot is held', () => {
    expect(busyWaitMs(busy(2), 0)).toBe(2_000)
  })

  it('waits the upload.busy figure when the server named none', () => {
    expect(busyWaitMs(busy(), 0)).toBe(BUSY_FALLBACK_WAIT_MS)
    expect(busyWaitMs(busy('soon'), 0)).toBe(BUSY_FALLBACK_WAIT_MS)
    expect(busyWaitMs(busy(0), 0)).toBe(BUSY_FALLBACK_WAIT_MS)
  })

  it('never stands still longer than half a minute at a time, whatever the server asked', () => {
    expect(busyWaitMs(busy(60), 0)).toBe(BUSY_LONGEST_WAIT_MS)
  })

  it('gives up once the photo has waited as long as a busy box deserves', () => {
    expect(busyWaitMs(busy(2), BUSY_PATIENCE_MS - 2_000)).toBe(2_000)
    expect(busyWaitMs(busy(2), BUSY_PATIENCE_MS - 1_999)).toBeNull()
  })

  it('waits out no other failure: a refusal, a dropped connection, a server that could not answer', () => {
    expect(busyWaitMs(new ApiError(415, 'image.unsupportedFormat'), 0)).toBeNull()
    expect(busyWaitMs(ApiError.network(), 0)).toBeNull()
    expect(busyWaitMs(new ApiError(503, 'unknown', { retryAfterSeconds: 2 }), 0)).toBeNull()
    expect(busyWaitMs(new Error('boom'), 0)).toBeNull()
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
