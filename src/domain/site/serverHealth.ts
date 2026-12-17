/**
 * The operator's server health (spec 44, section 3.2): one word for the whole box, and the rule that
 * colours a gauge.
 *
 * **The thresholds live here, not in the environment.** An operator who wants to know whether the
 * box is fine must not first have to read what the box was told to consider fine; the one number
 * that is configuration (`MIN_FREE_DISK_BYTES`, the floor under which uploads are refused) is passed
 * in. Every comparison below is pinned by a test that sits exactly on its edge.
 */

export const SERVER_HEALTH_STATES = ['ok', 'watch', 'alert'] as const
export type ServerHealthState = (typeof SERVER_HEALTH_STATES)[number]

/** A gauge at or above this share of its ceiling turns to the warning colour. */
export const GAUGE_WARNING_RATIO = 0.8

/** The application's memory against its cgroup ceiling: `alert` from here. */
export const MEMORY_ALERT_RATIO = 0.9
/** ... and `watch` from here. */
export const MEMORY_WATCH_RATIO = 0.75
/** The 99th percentile of the event-loop delay, in ms, from which the box is "watch". */
export const LOOP_P99_WATCH_MS = 200
/** The free disk is "watch" under this many times the floor `MIN_FREE_DISK_BYTES`. */
export const DISK_WATCH_FACTOR = 2

/** What the health reads: every figure may be missing when the box could not measure it. */
export interface ServerHealthReading {
  /** Free bytes of the disk holding the photographs; `null` when `statfs` failed. */
  readonly mediaFreeBytes: number | null
  /** `MIN_FREE_DISK_BYTES`. */
  readonly minFreeDiskBytes: number
  readonly appMemoryBytes: number
  /** The cgroup ceiling; `null` when there is none. */
  readonly appMemoryLimitBytes: number | null
  /** The 1-minute load average times 100. */
  readonly load1x100: number
  readonly cores: number
  readonly loopP99Ms: number
  /** 5xx answers during the last hour. */
  readonly serverErrorsLastHour: number
}

const memoryRatio = (reading: ServerHealthReading): number | null =>
  reading.appMemoryLimitBytes === null || reading.appMemoryLimitBytes <= 0
    ? null
    : reading.appMemoryBytes / reading.appMemoryLimitBytes

/**
 * `alert` when photographs would already be refused for lack of disk, or the application is within a
 * tenth of its memory ceiling; `watch` for the early signs; `ok` otherwise. A disk that could not be
 * read is `watch`: the upload guard fails closed on it, and the operator should look.
 */
export const evaluateServerHealth = (reading: ServerHealthReading): ServerHealthState => {
  const memory = memoryRatio(reading)
  if (reading.mediaFreeBytes !== null && reading.mediaFreeBytes < reading.minFreeDiskBytes) {
    return 'alert'
  }
  if (memory !== null && memory >= MEMORY_ALERT_RATIO) return 'alert'

  if (reading.mediaFreeBytes === null) return 'watch'
  if (reading.mediaFreeBytes < reading.minFreeDiskBytes * DISK_WATCH_FACTOR) return 'watch'
  if (memory !== null && memory >= MEMORY_WATCH_RATIO) return 'watch'
  if (reading.load1x100 >= reading.cores * 100) return 'watch'
  if (reading.loopP99Ms >= LOOP_P99_WATCH_MS) return 'watch'
  if (reading.serverErrorsLastHour >= 1) return 'watch'
  return 'ok'
}

/** Whether a gauge of `used` out of `total` is at or above {@link GAUGE_WARNING_RATIO}. A zero total never warns. */
export const gaugeIsWarning = (used: number, total: number): boolean =>
  total > 0 && used / total >= GAUGE_WARNING_RATIO
