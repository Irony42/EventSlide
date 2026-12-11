import type { RequestHandler } from 'express'
import { DomainError } from '../../../domain/shared/errors'
import { sendError } from '../presenters/send'

/**
 * How long a refused photograph upload is told to wait, in seconds.
 *
 * Not the two seconds of the slot refusal (`UPLOAD_BUSY_RETRY_AFTER_SECONDS`): the slots free as
 * soon as a body has been read, and this queue does not. The gate renders about a photograph a
 * second on the production box (58 to 64 a minute, measured 09/12/2026), and each request waiting
 * in it has more files behind the one it waits with (up to `MAX_FILES_PER_UPLOAD`, one at a time),
 * so a full queue takes tens of seconds to fall below its bound, not two. Twenty stays under the
 * 30 s the web app caps one wait at (`BUSY_LONGEST_WAIT_MS`), which would clamp anything longer.
 *
 * `retryAfterSecondsFor` of the clip queue does not fit: it is ten seconds a waiting clip, so a
 * queue of eight photographs would be told to wait eighty.
 */
export const PHOTO_QUEUE_BUSY_RETRY_AFTER_SECONDS = 20

export interface PhotoQueueGuardOptions {
  /**
   * How many photograph requests are waiting for their turn at the gate **now**. Read on every
   * request, never captured: the figure changes by the second.
   */
  readonly depth: () => number
  /** The most that may wait. At or above it a new upload is refused. */
  readonly max: number
}

/**
 * Refuses a photograph upload while too many requests are already waiting at the processing gate.
 *
 * The upload slot is freed when the response closes, but the use case keeps running after a
 * client hangs up (deliberately: the files belong to the handler once the body is complete). A
 * client that sends its whole body and leaves therefore holds a place in the gate's queue, with
 * its files on disk, while its slot is free. This is the only bound on those waiters.
 *
 * Mounted after `requireGuest` and the slot and rate limiters, and before the body is read: a
 * refused request costs no byte of the body, no staged file and no disk probe. Same answer as the
 * slot limiter (`429 upload.busy`), only the `Retry-After` is the truth about this queue.
 *
 * **The unit is a request.** It counts once for as long as it waits at the gate, whatever its number of files
 * (they are processed one at a time, and it takes its place again behind the others after each), so the
 * bound says nothing about photographs or bytes. Requests admitted and not finished are at most `max` plus
 * the upload slots plus the gate (8 + 4 + 2 = 14 by default): a burst admitted in the same instant can pass
 * `max`, because the depth moves when a body has been read, not when a request is admitted. A bound with
 * slack, not a lock; the disk-space guard remains the brake on bytes.
 */
export const createPhotoQueueGuard =
  ({ depth, max }: PhotoQueueGuardOptions): RequestHandler =>
  (_req, res, next) => {
    if (depth() >= max) {
      sendError(
        res,
        DomainError.rateLimited('upload.busy', {
          retryAfterSeconds: PHOTO_QUEUE_BUSY_RETRY_AFTER_SECONDS,
        }),
      )
      return
    }
    next()
  }
