import { beforeEach, describe, expect, it } from 'vitest'
import { createHistoryBuffer } from '../../../domain/site/serverHistory'
import { FakeClock } from '../../testing/fakeClock'
import {
  aServerReading,
  FakeServerProbe,
  FakeSiteMetricsDaily,
  GB,
} from '../../testing/fakeServerMonitor'
import { DAILY_RETENTION_DAYS, makeRecordServerSample } from './recordServerSample'

describe('recordServerSample', () => {
  let clock: FakeClock
  let probe: FakeServerProbe
  let daily: FakeSiteMetricsDaily
  let history: ReturnType<typeof createHistoryBuffer>
  let sample: () => Promise<void>

  beforeEach(() => {
    clock = new FakeClock(new Date('2026-12-17T10:00:30.000Z'))
    probe = new FakeServerProbe()
    daily = new FakeSiteMetricsDaily()
    history = createHistoryBuffer()
    sample = makeRecordServerSample({ probe, history, daily, clock })
  })

  it('pushes memory, load and loop delay into the ring', async () => {
    probe.reading = aServerReading({
      memory: { ...aServerReading().memory, appBytes: 123 },
      cpu: { load1x100: 45, load5x100: 0, load15x100: 0 },
      loop: { p99Ms: 9, maxMs: 30 },
    })
    await sample()
    expect(history.points()).toEqual([
      { at: clock.now().getTime(), memoryBytes: 123, load1x100: 45, loopP99Ms: 9 },
    ])
  })

  it('writes the disk reading of the day once, at the first sample', async () => {
    await sample()
    clock.advance(60_000)
    probe.reading = aServerReading({ media: { freeBytes: 1, totalBytes: 100 * GB } })
    await sample()

    expect([...daily.rows.keys()]).toEqual(['2026-12-17'])
    expect(daily.rows.get('2026-12-17')?.reading).toEqual({
      day: '2026-12-17',
      usedBytes: 50 * GB,
      freeBytes: 50 * GB,
    })
    expect(history.points()).toHaveLength(2)
  })

  it('writes again on the next UTC day', async () => {
    await sample()
    clock.advance(24 * 3_600_000)
    await sample()
    expect([...daily.rows.keys()]).toEqual(['2026-12-17', '2026-12-18'])
  })

  it('forgets the readings older than 400 days when it writes', async () => {
    const old = new Date(clock.now().getTime() - (DAILY_RETENTION_DAYS + 1) * 86_400_000)
    const edge = new Date(clock.now().getTime() - DAILY_RETENTION_DAYS * 86_400_000)
    await daily.record({ day: old.toISOString().slice(0, 10), usedBytes: 1, freeBytes: 1 }, old)
    await daily.record({ day: edge.toISOString().slice(0, 10), usedBytes: 1, freeBytes: 1 }, edge)
    await sample()
    expect([...daily.rows.keys()]).toEqual([edge.toISOString().slice(0, 10), '2026-12-17'])
  })

  it('writes no day when the media disk cannot be read, and tries again at the next sample', async () => {
    probe.reading = aServerReading({ media: null })
    await sample()
    expect(daily.rows.size).toBe(0)
    expect(history.points()).toHaveLength(1)

    probe.reading = aServerReading()
    await sample()
    expect(daily.rows.size).toBe(1)
  })

  it('never reports a negative use for a disk that reads fuller than its total', async () => {
    probe.reading = aServerReading({ media: { freeBytes: 10, totalBytes: 5 } })
    await sample()
    expect(daily.rows.get('2026-12-17')?.reading.usedBytes).toBe(0)
  })
})
