/**
 * The last day of the box's pulse, kept in memory (spec 44, section 3.5).
 *
 * One sample a minute (a timer of the composition root), 1 440 of them, oldest dropped first. It is
 * **lost at every restart, on purpose**: a curve that survived one would show a gap the operator could
 * not tell from a crash, and the only history worth keeping across restarts, the disk's, has its own
 * table (`site_metrics_daily`). The answer carries the points averaged by quarter of an hour, 96 at
 * most, which is what a chart of a day can draw.
 */

export const HISTORY_CAPACITY = 1440
export const QUARTER_MS = 15 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

export interface HistoryPoint {
  /** Epoch milliseconds of the sample (or of the start of the quarter, once aggregated). */
  readonly at: number
  /** The application's memory, in bytes. */
  readonly memoryBytes: number
  /** The 1-minute load average times 100. */
  readonly load1x100: number
  /** The event-loop delay's 99th percentile, in ms. */
  readonly loopP99Ms: number
}

export interface HistoryBuffer {
  push(point: HistoryPoint): void
  /** Oldest first. */
  points(): readonly HistoryPoint[]
}

/** A ring: once `capacity` points are held, each new one pushes the oldest out. */
export const createHistoryBuffer = (capacity: number = HISTORY_CAPACITY): HistoryBuffer => {
  if (!Number.isInteger(capacity) || capacity < 1) {
    throw new RangeError(`a history buffer needs a whole capacity of at least 1, got ${capacity}`)
  }
  const slots: HistoryPoint[] = []
  let next = 0
  return {
    push: (point) => {
      if (slots.length < capacity) {
        slots.push(point)
        return
      }
      slots[next] = point
      next = (next + 1) % capacity
    },
    points: () =>
      slots.length < capacity ? [...slots] : [...slots.slice(next), ...slots.slice(0, next)],
  }
}

const mean = (values: readonly number[]): number =>
  Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)

/**
 * The points of the last 24 hours before `nowMs`, grouped by quarter of an hour aligned on the epoch:
 * memory and load averaged, the delay's percentile kept at its worst. A quarter with no sample is
 * absent, not zero.
 */
export const aggregateByQuarterHour = (
  points: readonly HistoryPoint[],
  nowMs: number,
): readonly HistoryPoint[] => {
  const groups = new Map<number, HistoryPoint[]>()
  for (const point of points) {
    if (point.at <= nowMs - DAY_MS || point.at > nowMs) continue
    const start = Math.floor(point.at / QUARTER_MS) * QUARTER_MS
    const group = groups.get(start)
    if (group === undefined) groups.set(start, [point])
    else group.push(point)
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a - b)
    .map(([at, group]) => ({
      at,
      memoryBytes: mean(group.map((p) => p.memoryBytes)),
      load1x100: mean(group.map((p) => p.load1x100)),
      loopP99Ms: Math.max(...group.map((p) => p.loopP99Ms)),
    }))
}
