import { ApiError, RETRY_AFTER_DETAIL } from '../../../lib/http'

/**
 * How long a photo waits its turn when the box answers `429` (most often `upload.busy`: every
 * upload slot of the event is held, typically by a clip that takes minutes to leave a phone).
 *
 * A `429` is not this photo's fault and clears by itself, so the guest is not the one who should
 * have to try again. Before this, the row failed at once with "Beaucoup d'envois sont en cours",
 * and the guest had to press "Réessayer" until the slot came free: three photos sent beside a clip
 * on 08/12 in production failed that way while the clip took five minutes. The clip path already waited (`useClipUpload`, `waiting`); this is the photo path's equivalent,
 * without a stage of its own because a photo's wait is seconds.
 */

/** What the server's `upload.busy` asks for, used when a `429` carries no usable figure. */
export const BUSY_FALLBACK_WAIT_MS = 2_000

/**
 * The longest single wait honoured. The per-minute rate limiter may ask for up to a minute, and a
 * row standing still that long looks broken; asking again after this is cheap, the server
 * answers a `429` before reading the body's worth of work.
 */
export const BUSY_LONGEST_WAIT_MS = 30_000

/**
 * How long, in all, one photo keeps waiting before the guest is told and given the button. Long
 * enough for a clip from a phone on venue Wi-Fi to finish (two to five minutes were measured,
 * but it holds one slot of several), short enough that a box that stays full is said so.
 */
export const BUSY_PATIENCE_MS = 120_000

/**
 * How many milliseconds to wait before sending the photo again, or `null` when this failure is
 * not one to wait out (anything but a `429`) or the photo has waited long enough already.
 *
 * @param waitedMs what this photo has already waited for the same reason
 */
export const busyWaitMs = (cause: unknown, waitedMs: number): number | null => {
  if (!(cause instanceof ApiError) || cause.status !== 429) return null
  const asked = cause.details[RETRY_AFTER_DETAIL]
  const wait =
    typeof asked === 'number' && Number.isFinite(asked) && asked > 0
      ? Math.min(asked * 1000, BUSY_LONGEST_WAIT_MS)
      : BUSY_FALLBACK_WAIT_MS
  return waitedMs + wait > BUSY_PATIENCE_MS ? null : wait
}

/**
 * Waits `ms`, or rejects with an `AbortError` as soon as `signal` aborts (the guest took the
 * photo back, or the screen went away): a wait must not outlive the row it is for.
 */
export const pauseFor = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    const aborted = () => new DOMException('The wait was cancelled.', 'AbortError')
    if (signal.aborted) {
      reject(aborted())
      return
    }
    const onAbort = () => {
      clearTimeout(timer)
      reject(aborted())
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal.addEventListener('abort', onAbort, { once: true })
  })
