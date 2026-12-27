import type { Request, Response } from 'express'

/**
 * How long a transfer may hold one of the box's places without advancing, and how many places
 * one link or one guest may hold. Every figure of that rule is here, with its reason.
 *
 * A slow transfer is normal: a phone on a venue's Wi-Fi is exactly what these places are for.
 * What is ended is one that has stopped, so both thresholds sit far below any pace that could
 * ever finish.
 */

/**
 * A download whose reader takes nothing for this long is ended, and its place given back.
 *
 * Generous on purpose: progress shows in lumps, not byte by byte. The kernel accepts more only
 * once a good part of its send buffer has drained (up to a megabyte or two, twice over behind a
 * reverse proxy), so a slow but steady phone can look still for minutes. Five minutes holds down
 * to a few kilobytes a second.
 */
export const DOWNLOAD_STALL_MS = 5 * 60_000

/**
 * An upload that brought less than {@link UPLOAD_MIN_BYTES_PER_WINDOW} over this long is ended.
 * A minute rides out a phone changing access point, and several uploads of one phone taking
 * turns on one radio.
 */
export const UPLOAD_STALL_WINDOW_MS = 60_000

/**
 * 16 KiB a minute is under 300 bytes a second. A photograph or a clip at that pace would need
 * hours, far past `UPLOAD_BODY_TIMEOUT_SECONDS`, so none that could have finished is cut. A very
 * small body (a short voice message, a light logo) could have, in a few minutes: it is cut all
 * the same, and sent again.
 */
export const UPLOAD_MIN_BYTES_PER_WINDOW = 16 * 1024

/**
 * How many upload places of one kind one guest may hold, and never every place of their event
 * ({@link placesPerGuest}). The web app sends its photographs one at a time, beside the outbox it
 * drains and a voice message. A box at its defaults leaves a guest two places: a third request is
 * answered `429 upload.busy`, which the app waits out or retries by itself, losing nothing.
 */
export const UPLOAD_PLACES_PER_GUEST = 3

/** A guest's share of an event's places: the figure above, and never all of them. */
export const placesPerGuest = (perEvent: number): number =>
  Math.min(UPLOAD_PLACES_PER_GUEST, Math.max(1, perEvent - 1))

/**
 * How many archives one gallery link may stream at once: all but one of the box's four, the rule
 * of an event's upload places. An event has one link, sent to every guest, so its own guests keep
 * as many places as can be left to them without taking the last one from the other galleries.
 */
export const ARCHIVES_PER_LINK = 3

/** How many times a window is looked at: a cut comes at most one step after its window. */
const CHECKS_PER_WINDOW = 10

/**
 * Looks, every step, at how many bytes have moved, and calls `onStall` once when a whole window
 * moved fewer than `minBytes`. `waiting` says whether the other side owes any progress at all.
 * Returns the function that stops the watch.
 */
const watchProgress = ({
  windowMs,
  minBytes,
  moved,
  waiting,
  onStall,
}: {
  readonly windowMs: number
  readonly minBytes: number
  readonly moved: () => number
  readonly waiting: () => boolean
  readonly onStall: () => void
}): (() => void) => {
  let samples = [moved()]
  const timer = setInterval(() => {
    const now = moved()
    if (!waiting()) {
      samples = [now]
      return
    }
    samples.push(now)
    if (samples.length <= CHECKS_PER_WINDOW) return
    const oldest = samples.shift() ?? now
    if (now - oldest >= minBytes) return
    clearInterval(timer)
    onStall()
  }, windowMs / CHECKS_PER_WINDOW)
  // A watch must never be what keeps the process alive at shutdown.
  timer.unref()
  return () => clearInterval(timer)
}

/**
 * Ends a response whose reader has stopped reading, by closing its connection: the status line
 * is long gone, so this is the only way left to say the body is incomplete.
 *
 * Counted on the connection, and only while bytes are waiting to leave: a server still preparing
 * its answer is not a stalled reader. `req.socket` and not `res.socket`, which is `null` for a
 * response queued behind another on the same connection.
 */
export const watchDownload = (req: Request, stallMs: number): (() => void) => {
  const socket = req.socket
  return watchProgress({
    windowMs: stallMs,
    minBytes: 1,
    // What has left the process: written, less what is still queued.
    moved: () => socket.bytesWritten - socket.writableLength,
    waiting: () => socket.writableLength > 0,
    onStall: () => {
      req.context?.logger.info('download ended: its reader stopped reading')
      socket.destroy()
    },
  })
}

/**
 * Calls `onStall` when a request body has stopped arriving. Nothing is owed once the whole body
 * is in or an answer has gone.
 */
export const watchUpload = (req: Request, res: Response, onStall: () => void): (() => void) =>
  watchProgress({
    windowMs: UPLOAD_STALL_WINDOW_MS,
    minBytes: UPLOAD_MIN_BYTES_PER_WINDOW,
    moved: () => req.socket.bytesRead,
    waiting: () => !req.complete && !res.headersSent,
    onStall,
  })
