import { describe, expect, it } from 'vitest'
import { createHttpWindow, RESPONSE_OVERFLOW_MS, SLOT_MS } from './httpWindow'

const T0 = 1_800_000_000_000
const HOUR = 3_600_000

describe('the HTTP window', () => {
  it('is empty and calm when nothing was recorded', () => {
    expect(createHttpWindow().summary(T0)).toEqual({
      requests24h: 0,
      serverErrors24h: 0,
      serverErrorsLastHour: 0,
      lastServerErrorAt: null,
      medianMs: 0,
      p95Ms: 0,
    })
  })

  it('reads the median and the 95th percentile as the bound of the bucket they fall in', () => {
    const window = createHttpWindow()
    for (let i = 0; i < 90; i += 1) window.record(200, 4, T0)
    for (let i = 0; i < 10; i += 1) window.record(200, 400, T0)
    const summary = window.summary(T0)
    expect(summary.requests24h).toBe(100)
    expect(summary.medianMs).toBe(5)
    expect(summary.p95Ms).toBe(500)
  })

  it('puts a request slower than every bucket at the overflow value', () => {
    const window = createHttpWindow()
    window.record(200, 60_000, T0)
    expect(window.summary(T0).p95Ms).toBe(RESPONSE_OVERFLOW_MS)
  })

  it('counts 5xx only, and remembers the instant of the last one', () => {
    const window = createHttpWindow()
    window.record(404, 3, T0)
    window.record(499, 3, T0)
    window.record(500, 3, T0 + 1000)
    window.record(503, 3, T0 + 2000)
    const summary = window.summary(T0 + 3000)
    expect(summary.serverErrors24h).toBe(2)
    expect(summary.lastServerErrorAt).toBe(T0 + 2000)
  })

  it('splits the last hour from the last day', () => {
    const window = createHttpWindow()
    window.record(500, 3, T0)
    window.record(500, 3, T0 + 5 * HOUR)
    const summary = window.summary(T0 + 5 * HOUR + 60_000)
    expect(summary.serverErrors24h).toBe(2)
    expect(summary.serverErrorsLastHour).toBe(1)
  })

  it('forgets a day after, but keeps the instant of the last error', () => {
    const window = createHttpWindow()
    window.record(500, 3, T0)
    const summary = window.summary(T0 + 24 * HOUR + SLOT_MS)
    expect(summary.requests24h).toBe(0)
    expect(summary.serverErrors24h).toBe(0)
    expect(summary.lastServerErrorAt).toBe(T0)
  })

  it('drops old slots when new requests arrive, so memory stays bounded', () => {
    const window = createHttpWindow()
    window.record(200, 3, T0)
    window.record(200, 3, T0 + 25 * HOUR)
    expect(window.summary(T0 + 25 * HOUR).requests24h).toBe(1)
  })
})
