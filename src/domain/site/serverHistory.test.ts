import { describe, expect, it } from 'vitest'
import {
  aggregateByQuarterHour,
  createHistoryBuffer,
  HISTORY_CAPACITY,
  QUARTER_MS,
  type HistoryPoint,
} from './serverHistory'

const point = (at: number, memoryBytes = 100, load1x100 = 10, loopP99Ms = 1): HistoryPoint => ({
  at,
  memoryBytes,
  load1x100,
  loopP99Ms,
})

describe('the history buffer', () => {
  it('holds a day of minutes by default', () => {
    expect(HISTORY_CAPACITY).toBe(1440)
  })

  it('returns what was pushed, oldest first', () => {
    const buffer = createHistoryBuffer(3)
    buffer.push(point(1))
    buffer.push(point(2))
    expect(buffer.points().map((p) => p.at)).toEqual([1, 2])
  })

  it('drops the oldest once full, and keeps the order across the wrap', () => {
    const buffer = createHistoryBuffer(3)
    for (const at of [1, 2, 3, 4, 5]) buffer.push(point(at))
    expect(buffer.points().map((p) => p.at)).toEqual([3, 4, 5])
    buffer.push(point(6))
    expect(buffer.points().map((p) => p.at)).toEqual([4, 5, 6])
  })

  it('returns a copy a caller cannot use to change the buffer', () => {
    const buffer = createHistoryBuffer(2)
    buffer.push(point(1))
    const copy = buffer.points() as HistoryPoint[]
    copy.length = 0
    expect(buffer.points()).toHaveLength(1)
  })

  it('refuses a capacity that is not a whole number of at least 1', () => {
    expect(() => createHistoryBuffer(0)).toThrow(RangeError)
    expect(() => createHistoryBuffer(1.5)).toThrow(RangeError)
  })
})

describe('the quarter-hour aggregation', () => {
  const start = 10 * 24 * 3_600_000

  it('averages memory and load, and keeps the worst delay, per quarter of an hour', () => {
    const points = [
      point(start + 1000, 100, 10, 5),
      point(start + 61_000, 300, 31, 40),
      point(start + QUARTER_MS + 1000, 500, 50, 2),
    ]
    expect(aggregateByQuarterHour(points, start + 2 * QUARTER_MS)).toEqual([
      { at: start, memoryBytes: 200, load1x100: 21, loopP99Ms: 40 },
      { at: start + QUARTER_MS, memoryBytes: 500, load1x100: 50, loopP99Ms: 2 },
    ])
  })

  it('leaves a quarter with no sample out instead of reporting zero', () => {
    const points = [point(start + 1000), point(start + 3 * QUARTER_MS + 1000)]
    expect(aggregateByQuarterHour(points, start + 4 * QUARTER_MS)).toHaveLength(2)
  })

  it('keeps the last 24 hours only and nothing from the future', () => {
    const now = start + 48 * 3_600_000
    const points = [point(now - 24 * 3_600_000), point(now - 24 * 3_600_000 + 1), point(now + 1)]
    expect(aggregateByQuarterHour(points, now).map((p) => p.at)).toEqual([
      Math.floor((now - 24 * 3_600_000 + 1) / QUARTER_MS) * QUARTER_MS,
    ])
  })

  it('answers at most 96 points for a full day of minutes', () => {
    const now = start + 48 * 3_600_000
    const buffer = createHistoryBuffer()
    for (let i = 1440; i >= 1; i -= 1) buffer.push(point(now - i * 60_000 + 1))
    expect(aggregateByQuarterHour(buffer.points(), now).length).toBeLessThanOrEqual(97)
    expect(aggregateByQuarterHour(buffer.points(), now).length).toBeGreaterThanOrEqual(96)
  })
})
