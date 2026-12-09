import { randomBytes } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { mkdir, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import {
  StagedUploadBudgetExceeded,
  type StagedUploadStore,
} from '../../application/ports/stagedUploadStore'

/**
 * The real `StagedUploadStore`: plain `node:fs` on a path multer wrote, or on one it writes here.
 *
 * The view is built with an explicit offset and length because a small read can come from
 * Node's shared buffer pool, where the `Buffer` is a window onto a larger allocation and
 * `.buffer` alone would hand on the whole pool.
 */
const ignore = (): void => undefined

export const fsStagedUploadStore: StagedUploadStore = {
  read: async (path) => {
    const read = await readFile(path)
    return new Uint8Array(read.buffer, read.byteOffset, read.byteLength)
  },

  write: async (source, { directory, budget }) => {
    // No stream here is ever without an error listener, from the first line: destroying one with an
    // error nobody listens for is an uncaughtException, and the process exits on those. The source can
    // be destroyed while the directory is being made, before `pipeline` has wired anything.
    ;(source as Partial<NodeJS.EventEmitter>).on?.('error', ignore)
    await mkdir(directory, { recursive: true })
    // Random, never derived from anything the client sent. `wx` refuses to follow or replace an
    // existing path, so a collision (2^-128) fails rather than overwrites.
    const path = join(directory, `${randomBytes(16).toString('hex')}.part`)
    let bytes = 0

    // Counts as the stream is read: a chunk the budget refuses is never written.
    const counter = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        if (!budget(chunk.length)) {
          callback(new StagedUploadBudgetExceeded())
          return
        }
        bytes += chunk.length
        callback(null, chunk)
      },
    })

    const out = createWriteStream(path, { flags: 'wx' })
    counter.on('error', ignore)
    out.on('error', ignore)

    try {
      // `pipeline` keeps backpressure end to end and destroys every stream when one fails, so
      // the descriptor is closed before the promise settles and the file below can be removed.
      await pipeline(source as NodeJS.ReadableStream, counter, out)
    } catch (cause) {
      await rm(path, { force: true }).catch(() => undefined)
      throw cause
    }
    return { path, bytes }
  },

  remove: async (path) => {
    await rm(path, { force: true })
  },
}
