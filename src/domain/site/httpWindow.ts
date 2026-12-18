/**
 * What the HTTP layer did over the last day (spec 44, section 3.2): how many 5xx it answered, and how
 * long a request took, as a median and a 95th percentile.
 *
 * In memory and lost at a restart, like the curves. **Counters in slots of five minutes** (288 of
 * them), each holding the 5xx count and a histogram of durations in fixed buckets, so a day of traffic
 * costs a few kilobytes whatever the load, and "the last hour" is the twelve newest slots. The
 * percentile is the upper bound of the bucket the rank falls in: an honest "at most", not a pretend
 * precision. Nothing about a request is kept but its status class and its duration: no path, no
 * address, no identifier.
 */

/** Upper bounds, in ms, of the duration buckets; a request slower than the last falls in an overflow bucket. */
export const RESPONSE_BUCKETS_MS = [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000] as const
/** What an overflow request reports as its percentile: the last bound, doubled. */
export const RESPONSE_OVERFLOW_MS = 10_000

export const SLOT_MS = 5 * 60 * 1000
const WINDOW_MS = 24 * 60 * 60 * 1000
const HOUR_MS = 60 * 60 * 1000

interface Slot {
  counts: readonly number[]
  errors: number
}

export interface HttpSummary {
  /** Requests counted over the last 24 hours (the ones that are measured at all). */
  readonly requests24h: number
  readonly serverErrors24h: number
  readonly serverErrorsLastHour: number
  /** Epoch ms of the latest 5xx the process saw, even when it is older than a day; `null` if none. */
  readonly lastServerErrorAt: number | null
  readonly medianMs: number
  readonly p95Ms: number
}

export interface HttpWindow {
  record(status: number, durationMs: number, nowMs: number): void
  summary(nowMs: number): HttpSummary
}

const bucketOf = (durationMs: number): number => {
  const index = RESPONSE_BUCKETS_MS.findIndex((bound) => durationMs <= bound)
  return index === -1 ? RESPONSE_BUCKETS_MS.length : index
}

/** One bucket's count, or 0 past the end: `slice` answers an empty list rather than `undefined`. */
const countAt = (counts: readonly number[], index: number): number =>
  counts.slice(index, index + 1).reduce((sum, count) => sum + count, 0)

const percentile = (counts: readonly number[], total: number, share: number): number => {
  if (total === 0) return 0
  const rank = Math.ceil(total * share)
  const cumulative = counts.reduce<number[]>(
    (all, count) => [...all, (all.at(-1) ?? 0) + count],
    [],
  )
  // The first bucket whose running total reaches the rank; the last one holds the overflow.
  return RESPONSE_BUCKETS_MS[cumulative.findIndex((seen) => seen >= rank)] ?? RESPONSE_OVERFLOW_MS
}

export const createHttpWindow = (): HttpWindow => {
  const slots = new Map<number, Slot>()
  let lastError: number | null = null

  const slotIndex = (nowMs: number): number => Math.floor(nowMs / SLOT_MS)
  const prune = (nowMs: number): void => {
    const oldest = slotIndex(nowMs - WINDOW_MS)
    for (const index of slots.keys()) if (index <= oldest) slots.delete(index)
  }

  return {
    record: (status, durationMs, nowMs) => {
      prune(nowMs)
      const index = slotIndex(nowMs)
      let slot = slots.get(index)
      if (slot === undefined) {
        slot = { counts: new Array<number>(RESPONSE_BUCKETS_MS.length + 1).fill(0), errors: 0 }
        slots.set(index, slot)
      }
      const bucket = bucketOf(durationMs)
      slot.counts = slot.counts.map((count, index) => (index === bucket ? count + 1 : count))
      if (status >= 500) {
        slot.errors += 1
        lastError = nowMs
      }
    },

    summary: (nowMs) => {
      prune(nowMs)
      let errors24h = 0
      let errorsLastHour = 0
      const hourStart = slotIndex(nowMs - HOUR_MS)
      for (const [index, slot] of slots) {
        errors24h += slot.errors
        if (index > hourStart) errorsLastHour += slot.errors
      }
      const counts = Array.from({ length: RESPONSE_BUCKETS_MS.length + 1 }, (_, bucket) =>
        [...slots.values()].reduce((sum, slot) => sum + countAt(slot.counts, bucket), 0),
      )
      const total = counts.reduce((sum, count) => sum + count, 0)
      return {
        requests24h: total,
        serverErrors24h: errors24h,
        serverErrorsLastHour: errorsLastHour,
        lastServerErrorAt: lastError,
        medianMs: percentile(counts, total, 0.5),
        p95Ms: percentile(counts, total, 0.95),
      }
    },
  }
}
