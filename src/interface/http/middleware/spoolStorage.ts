import type { Request } from 'express'
import type multer from 'multer'
import { PassThrough } from 'node:stream'
import {
  StagedUploadBudgetExceeded,
  type StagedUploadStore,
} from '../../../application/ports/stagedUploadStore'
import { DomainError } from '../../../domain/shared/errors'

/**
 * A multer storage engine that **spools** every file of a request to disk and bounds what the
 * whole request may spool.
 *
 * `multer.diskStorage` streams to disk too, but it has no aggregate bound, and the bound is the
 * point: `limits.fileSize` caps one file and `limits.files` the count, nothing caps the product
 * (20 x 25 MB at the defaults). The bound is checked **while the stream is read**, by the
 * staged-upload store, chunk by chunk, so the request is cut off at the chunk that crosses the
 * line and the bytes after it are drained, never written.
 *
 * ## The traps, and what answers each
 *
 * - **Exactly one callback per file.** multer counts pending writes: a second callback, or none,
 *   corrupts its bookkeeping or hangs the request. `settle` is the only door.
 * - **The file stream is multer's.** multer registers its own `error` listener on it and aborts
 *   the request with whatever it carries. If the store were handed that stream it would destroy
 *   it with its own error on failure, and multer would answer with that raw error (a 500) instead
 *   of the refusal this engine maps. So the store reads a `PassThrough` fed by `pipe`, and on
 *   failure the engine unpipes and **drains** the real stream: the rest of the body is read and
 *   thrown away, as `multer` itself does after an abort.
 * - **A client that hangs up mid-file.** `pipe` does not forward errors or an early close, so
 *   both are forwarded by hand; otherwise the store would wait for an end that never comes and
 *   the partial file would live as long as the process.
 * - **No file outlives its request.** The store removes the partial file of a write that fails.
 *   multer calls `_removeFile` for every complete file when a later one aborts the request. And
 *   every path is also tracked per request and swept when the response closes (whatever way the
 *   request ended: the body deadline, a hang-up, a thrown handler) and by {@link sweepSpool},
 *   which the route runs in the handler's `finally`. A file that completes after the sweep ran
 *   is removed on the spot. Removal is idempotent, so the paths overlap harmlessly.
 *
 * The names on disk are the store's random ones; the client's file name stays `originalname`,
 * metadata that never becomes a path (CLAUDE.md §3, rule 4).
 */

interface SpoolState {
  /** Bytes spooled so far, across every file of the request. */
  spent: number
  /** Paths still on disk that this request owns. */
  readonly paths: Set<string>
  /** The files being written right now: the part of the request no path is known for yet. */
  readonly inflight: Set<PassThrough>
  /** The request is over: whatever lands from now on is removed at once. */
  over: boolean
}

export interface SpoolOptions {
  readonly stagedUploads: StagedUploadStore
  /** Where the files go. Under `MEDIA_ROOT`, never `os.tmpdir()` (the container is read-only). */
  readonly directory: string
  /** What one request may spool in all. */
  readonly maxBytesPerRequest: number
}

export interface Spool {
  readonly storage: multer.StorageEngine
  /** Removes every file the request still owns. Safe to call more than once. */
  readonly sweep: (req: Request) => Promise<void>
}

const quietRemove = async (store: StagedUploadStore, path: string): Promise<void> => {
  // A leaked temp file is removed at the next boot, when the composition root empties
  // MEDIA_ROOT/.uploads; failing a guest's request over the cleanup would be worse.
  await store.remove(path).catch(() => undefined)
}

export const createSpool = ({
  stagedUploads,
  directory,
  maxBytesPerRequest,
}: SpoolOptions): Spool => {
  const states = new WeakMap<Request, SpoolState>()

  const sweepState = async (state: SpoolState): Promise<void> => {
    state.over = true
    // A file still arriving has no path to remove yet. Ending its sink ends the store's write,
    // which removes the partial file itself. This is what the body deadline needs: it answers 408
    // while the body may still be coming, and multer, which learns of an abort from the request,
    // may never be told.
    for (const sink of state.inflight)
      sink.destroy(new Error('the response ended before the upload'))
    const paths = [...state.paths]
    state.paths.clear()
    await Promise.all(paths.map((path) => quietRemove(stagedUploads, path)))
  }

  const stateOf = (req: Request): SpoolState => {
    const known = states.get(req)
    if (known !== undefined) return known

    const state: SpoolState = { spent: 0, paths: new Set(), inflight: new Set(), over: false }
    states.set(req, state)
    // The backstop for every exit the handler's `finally` never sees: the body deadline answering
    // 408, a client that hung up, a multer error that went to the error handler.
    req.res?.once('close', () => void sweepState(state))
    return state
  }

  const storage: multer.StorageEngine = {
    _handleFile(req, file, callback) {
      const state = stateOf(req)
      const source = file.stream
      const sink = new PassThrough()
      // Exactly one callback per file: the two handlers of the write below are exclusive, and
      // this is the only place either of them reaches multer.
      const settle = (error: unknown, info?: Partial<Express.Multer.File>): void => {
        state.inflight.delete(sink)
        callback(error, info)
      }

      state.inflight.add(sink)
      source.pipe(sink)
      source.once('error', (error) => sink.destroy(error))
      source.once('close', () => {
        if (!source.readableEnded) sink.destroy(new Error('upload stream closed early'))
      })

      stagedUploads
        .write(sink, {
          directory,
          budget: (chunkBytes) => {
            if (state.spent + chunkBytes > maxBytesPerRequest) return false
            state.spent += chunkBytes
            return true
          },
        })
        .then(
          async ({ path, bytes }) => {
            if (state.over) {
              // The request ended while this file was still landing, so nobody will sweep it.
              await quietRemove(stagedUploads, path)
              settle(new Error('the request ended before the file was staged'))
              return
            }
            state.paths.add(path)
            settle(null, { path, size: bytes, destination: directory })
          },
          (cause: unknown) => {
            source.unpipe(sink)
            source.resume()
            settle(
              cause instanceof StagedUploadBudgetExceeded
                ? DomainError.quotaExceeded('upload.tooLarge', { max: maxBytesPerRequest })
                : cause,
            )
          },
        )
    },

    _removeFile(req, file, callback) {
      states.get(req)?.paths.delete(file.path)
      stagedUploads.remove(file.path).then(
        () => callback(null),
        (cause: unknown) => callback(cause instanceof Error ? cause : new Error(String(cause))),
      )
    },
  }

  return {
    storage,
    sweep: async (req) => {
      const state = states.get(req)
      if (state !== undefined) await sweepState(state)
    },
  }
}
