import { describe, expect, it } from 'vitest'
import { projectDisk, type DailyDiskReading } from './diskProjection'

const GB = 1_000_000_000
const day = (n: number): string => `2026-11-${String(n).padStart(2, '0')}`
const growing = (days: number, perDay: number, free: number): DailyDiskReading[] =>
  Array.from({ length: days }, (_, i) => ({
    day: day(i + 1),
    usedBytes: 10 * GB + i * perDay,
    freeBytes: free - i * perDay,
  }))

describe('the disk projection', () => {
  it('measures the growth per day and says when the disk is full', () => {
    const trend = projectDisk(growing(10, GB, 50 * GB))
    expect(trend.growthBytesPerDay).toBe(GB)
    expect(trend.daysToFull).toBe(41)
  })

  it('gives no date before seven readings', () => {
    const trend = projectDisk(growing(6, GB, 50 * GB))
    expect(trend.growthBytesPerDay).toBe(GB)
    expect(trend.daysToFull).toBeNull()
    expect(projectDisk(growing(7, GB, 50 * GB)).daysToFull).not.toBeNull()
  })

  it('gives no date for a disk that is flat or shrinking, and reports no negative growth', () => {
    expect(projectDisk(growing(10, 0, 50 * GB))).toMatchObject({
      growthBytesPerDay: 0,
      daysToFull: null,
    })
    expect(projectDisk(growing(10, -GB, 50 * GB))).toMatchObject({
      growthBytesPerDay: 0,
      daysToFull: null,
    })
  })

  it('has no growth with a single reading or none', () => {
    expect(projectDisk(growing(1, GB, GB)).growthBytesPerDay).toBe(0)
    expect(projectDisk([])).toEqual({ days: [], growthBytesPerDay: 0, daysToFull: null })
  })

  it('sorts the readings and keeps the last thirty days', () => {
    const readings = growing(40, GB, 100 * GB).reverse()
    const trend = projectDisk(readings)
    expect(trend.days).toHaveLength(30)
    expect(trend.days[0]?.day).toBe(day(11))
    expect(trend.days[29]?.day).toBe(day(40))
  })

  it('uses the slope of all readings, not the gap between the first and the last', () => {
    const noisy = growing(10, GB, 50 * GB)
    noisy[9] = { ...(noisy[9] as DailyDiskReading), usedBytes: 10 * GB + 20 * GB }
    expect(projectDisk(noisy).growthBytesPerDay).toBeGreaterThan(GB)
    expect(projectDisk(noisy).growthBytesPerDay).toBeLessThan(20 * GB)
  })
})
