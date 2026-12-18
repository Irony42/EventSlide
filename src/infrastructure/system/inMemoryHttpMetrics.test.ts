import { describe, expect, it } from 'vitest'
import { FakeClock } from '../../application/testing/fakeClock'
import { createInMemoryHttpMetrics } from './inMemoryHttpMetrics'

describe('the in-memory HTTP metrics', () => {
  it('records at the clock of the box and summarises the same window', () => {
    const clock = new FakeClock(new Date('2026-12-17T10:00:00.000Z'))
    const metrics = createInMemoryHttpMetrics(clock)
    metrics.record(500, 20)
    metrics.record(200, 3)
    expect(metrics.summary()).toMatchObject({
      requests24h: 2,
      serverErrors24h: 1,
      lastServerErrorAt: clock.now().getTime(),
    })
    clock.advance(25 * 3_600_000)
    expect(metrics.summary().requests24h).toBe(0)
  })
})
