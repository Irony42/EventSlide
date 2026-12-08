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

/** The first wait, and what `upload.busy` itself asks for (`Retry-After: 2`). */
export const BUSY_FIRST_WAIT_MS = 2_000

/**
 * The longest single wait. The per-minute rate limiter may ask for up to a minute, and a row
 * standing still that long looks broken; asking again after this is cheap.
 */
export const BUSY_LONGEST_WAIT_MS = 30_000

/**
 * How long, in all, a run of the queue keeps waiting before the guest is told and given the
 * button. Long enough for a clip from a phone on venue Wi-Fi to finish (two to five minutes were
 * measured, but it holds one slot of several), short enough that a box that stays full is said so.
 */
export const BUSY_PATIENCE_MS = 120_000

/**
 * What a run of the queue has already spent waiting on a full box: how many `429`s it waited out
 * and for how long. Shared by the photos of one run and cleared when one gets through, so a
 * batch behind a full box waits once, not once per photo.
 */
export interface BusyWaits {
  readonly attempts: number
  readonly waitedMs: number
}

export const NO_BUSY_WAITS: BusyWaits = { attempts: 0, waitedMs: 0 }

/**
 * How many milliseconds to wait before sending again, or `null` when this failure is not one to
 * wait out (anything but a `429`) or the run has waited long enough already.
 *
 * **The waits double** (2, 4, 8, 16, 30, 30… seconds), never below what the server asked. A flat
 * two seconds would spend the guest's own per-minute upload allowance: the guest limiter sits
 * before the slot check on the upload route and counts every request, including the ones the
 * slot check then refuses, so a phone asking every two seconds would turn `upload.busy` into
 * `rate.limited`, and a room of phones behind one NAT into the per-address limit. Doubling keeps
 * a two-minute wait at eight requests.
 */
export const busyWaitMs = (cause: unknown, spent: BusyWaits): number | null => {
  if (!(cause instanceof ApiError) || cause.status !== 429) return null
  const asked = cause.details[RETRY_AFTER_DETAIL]
  const askedMs =
    typeof asked === 'number' && Number.isFinite(asked) && asked > 0 ? asked * 1000 : 0
  const backoffMs = BUSY_FIRST_WAIT_MS * 2 ** spent.attempts
  const wait = Math.min(Math.max(askedMs, backoffMs), BUSY_LONGEST_WAIT_MS)
  return spent.waitedMs + wait > BUSY_PATIENCE_MS ? null : wait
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
