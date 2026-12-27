import type { RequestHandler } from 'express'
import { DomainError } from '../../../domain/shared/errors'

/**
 * What the multipart parser says about a body it cannot read (busboy 1.x, the parser behind
 * multer). Its errors are plain `Error`s with no code and no type, so the sentence is all there is
 * to know them by; a parser upgrade that reworded one is caught by `unreadableRequests.test.ts`,
 * which sends real malformed bodies.
 */
const UNREADABLE =
  /^(Multipart: Boundary not found|Malformed content type|Unsupported content type: |Malformed part header|Unexpected end of (form|file)$)/

const isUnreadableMultipart = (error: unknown): boolean =>
  error instanceof Error && UNREADABLE.test(error.message)

/**
 * Wraps a multer middleware so that a body it cannot read is the caller's `400`, not a bug.
 *
 * **Only the parser's own sentences are translated, and only here.** A disk that refuses the
 * bytes, a client that hung up (multer says `Request aborted`) and a bug of ours say something
 * else: they go on to the error handler as they came. multer's own refusals (a limit, a part with
 * no name) carry a code and are translated there.
 */
export const multipartBody =
  (parse: RequestHandler): RequestHandler =>
  (req, res, next) => {
    void parse(req, res, (error?: unknown) => {
      next(isUnreadableMultipart(error) ? DomainError.invalid('upload.rejected') : error)
    })
  }
