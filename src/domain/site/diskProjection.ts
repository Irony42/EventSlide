/**
 * The disk's trend over the last days (spec 44, section 3.6): how fast the photographs grow, and
 * when the disk would be full at that pace.
 *
 * Pure arithmetic over one reading a day. The pace is the least-squares slope of the bytes used by
 * the media disk against the day index; a box that is shrinking or flat has no projection, and
 * neither has one that has not been watched for {@link MIN_DAYS_FOR_PROJECTION} days, because two
 * points draw any line the operator would like to believe.
 */

export const MIN_DAYS_FOR_PROJECTION = 7
export const DISK_TREND_DAYS = 30

export interface DailyDiskReading {
  /** `YYYY-MM-DD`. */
  readonly day: string
  readonly usedBytes: number
  readonly freeBytes: number
}

export interface DiskTrend {
  /** The last readings, oldest first, at most {@link DISK_TREND_DAYS}. */
  readonly days: readonly DailyDiskReading[]
  /** Bytes gained per day; zero when the disk is flat or shrinking, or with fewer than two readings. */
  readonly growthBytesPerDay: number
  /** Days until the free space is gone at that pace; `null` without a growth or enough readings. */
  readonly daysToFull: number | null
}

const slopePerReading = (values: readonly number[]): number => {
  const n = values.length
  if (n < 2) return 0
  const meanX = (n - 1) / 2
  const meanY = values.reduce((sum, value) => sum + value, 0) / n
  let covariance = 0
  let variance = 0
  values.forEach((value, index) => {
    covariance += (index - meanX) * (value - meanY)
    variance += (index - meanX) ** 2
  })
  return covariance / variance
}

/** `readings` in any order; only the last {@link DISK_TREND_DAYS} days are kept. */
export const projectDisk = (readings: readonly DailyDiskReading[]): DiskTrend => {
  const days = [...readings].sort((a, b) => a.day.localeCompare(b.day)).slice(-DISK_TREND_DAYS)
  const growth = Math.max(0, Math.round(slopePerReading(days.map((day) => day.usedBytes))))
  const latest = days[days.length - 1]
  const daysToFull =
    latest === undefined || growth === 0 || days.length < MIN_DAYS_FOR_PROJECTION
      ? null
      : Math.floor(latest.freeBytes / growth)
  return { days, growthBytesPerDay: growth, daysToFull }
}
