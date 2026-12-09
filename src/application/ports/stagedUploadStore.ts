/**
 * The files the HTTP layer's multipart parser stages on disk, and nothing else.
 *
 * A clip, a voice message and (since the photo spool) every photograph of a request stream to
 * `MEDIA_ROOT/.uploads` while they arrive, so a dozen slow phones are not a dozen buffers on the
 * heap; this port is how the route writes such a file, then reads it once and deletes it. A port
 * rather than `node:fs` in the route, for the usual two reasons: `src/interface/http` may not
 * import `node:fs` (lint forbids it), and the fs calls become one adapter with one test.
 *
 * It is not a general file store: it takes a path it chose itself or one multer chose, never one
 * a client sent.
 */

/**
 * What a request may still stage, asked **chunk by chunk while the stream is read**. `true` lets
 * the chunk through; `false` refuses it and ends the write with {@link StagedUploadBudgetExceeded}
 * before that chunk reaches the disk. The count lives with the caller, because it spans the
 * several files of one request and the store only ever sees one stream at a time.
 */
export type StagedUploadBudget = (chunkBytes: number) => boolean

/** A file the store wrote: where, and how many bytes. */
export interface StagedFile {
  readonly path: string
  readonly bytes: number
}

/** The budget refused a chunk. The partial file is already gone when this is thrown. */
export class StagedUploadBudgetExceeded extends Error {
  constructor() {
    super('the request staged more bytes than its budget allows')
    this.name = 'StagedUploadBudgetExceeded'
  }
}

export interface StagedUploadStore {
  /**
   * The whole file as bytes, **viewed rather than copied**: a `Uint8Array` over the buffer the
   * read produced, so one allocation of the file's size is the floor and not two. Rejects when
   * the file cannot be read.
   */
  read(path: string): Promise<Uint8Array>

  /**
   * Streams `source` into a new file of a **server-generated random name** under `directory`
   * (created when absent), honouring backpressure. Settles exactly once:
   *
   * - resolves with the file when the source ended;
   * - rejects with {@link StagedUploadBudgetExceeded} when `budget` refused a chunk;
   * - rejects with the underlying error when the source or the disk failed (a client that hung
   *   up, `ENOSPC`).
   *
   * **On every rejection the partial file is removed before the promise settles**, so a caller
   * that only handles the failure has nothing left on disk for that file.
   */
  write(
    source: AsyncIterable<Uint8Array>,
    options: { readonly directory: string; readonly budget: StagedUploadBudget },
  ): Promise<StagedFile>

  /**
   * Deletes the file. A file that is already gone is not an error (it is the second of two
   * cleanups, the early one and the `finally`); any other failure rejects.
   */
  remove(path: string): Promise<void>
}
