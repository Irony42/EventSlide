import { randomUUID } from 'node:crypto'
import type { ErrorRequestHandler, Request, RequestHandler, Response } from 'express'
import { ZodError } from 'zod'
import { DomainError } from '../../../domain/shared/errors'
import type { Logger } from '../../../application/ports/logger'
import { sendError, sendErrorAt, statusForKind } from '../presenters/send'

/**
 * Where a link's token sits in a path: a shared gallery's `/g/<token>` and
 * `/api/gallery/<token>/…`, a password-reset link's `/password/reset/<token>` (G2-08 /
 * P3-09 — the page the mailed link opens, served by the SPA fallback, so the path is
 * exactly what `requestContext` stamps on every line written while it is served), and an
 * invitation's `/invite/<token>` and `/api/invitations/<token>/…` (G2-09 / P3-10, the same
 * page and the routes it calls), a guest invitation's `/i/<token>` and `/api/i/<token>/…` (spec 29: stored in the clear, so
 * it must not also sit in the logs), and the join lookup's `/api/join/<code>`: a printed join code
 * is a credential of a lesser grade, but it is one, and it is the first the API takes from a
 * path (`POST /api/join` carries it in the body, and has no further segment for this to match).
 * Case-insensitive, as Express's routing is — `/API/Gallery/<token>` reaches the same
 * route. `/api/gallery-media/…` does not match: it carries a link's id and a signature,
 * neither of which opens anything alone.
 *
 * It is anchored, so it is only ever tried on a path that `normalisedForMatch` has put in
 * one spelling.
 */
const TOKEN_IN_PATH =
  /^(\/api\/gallery|\/g|\/password\/reset|\/invite|\/api\/invitations|\/api\/join|\/i|\/api\/i|\/signup\/confirm|\/api\/signup\/confirm)\/[^/]+/i

/**
 * A guest's stop token is the one credential that sits in the **second** segment of a path, after a fixed word:
 * `/api/i/mail-stop/<token>` (spec 45). `TOKEN_IN_PATH` would take `mail-stop` for the token and log the real one,
 * so this pattern is tried first.
 */
const MAIL_STOP_IN_PATH = /^(\/api\/i\/mail-stop)\/[^/]+/i

/** A letter, a digit or one of `-._~`: the characters RFC 3986 section 2.3 calls unreserved. */
const UNRESERVED = /^[A-Za-z0-9\-._~]$/

/**
 * `.` is dropped. `..` is either kept as a segment or takes the segment before it with it,
 * never the root.
 */
const withoutDotSegments = (path: string, resolveParents: boolean): string => {
  const kept: string[] = []
  for (const segment of path.split('/')) {
    if (segment === '.') continue
    if (segment === '..' && resolveParents) {
      if (kept.length > 1) kept.pop()
      continue
    }
    kept.push(segment)
  }
  return kept.join('/')
}

/**
 * The path in the spellings a pattern can be anchored on.
 *
 * Two requests can name the same address in different bytes, and the pattern above sees
 * bytes. Three spellings are undone, each one a way a client, a proxy or Express itself
 * reads two paths as one:
 *
 * - **A doubled slash.** A proxy that merges slashes sends `/api//invitations/<t>` on as
 *   `/api/invitations/<t>`. Express does not route the doubled form (it falls to the client
 *   fallback), but a log line carries what the client sent, so it is read as the address.
 * - **A percent-escape of an unreserved character.** RFC 3986 says `%67` and `g` are the same
 *   character, so `/%67/<t>` is `/g/<t>` to a decoder, a proxy or a client library.
 * - **A dot segment.** `/g/./<t>` reaches the gallery page: the page routes are wildcards, so
 *   Express hands `.` and the token to the handler as two segments. A client that sends the
 *   path as it was typed (`curl --path-as-is`) gets there; a browser would have removed it.
 *   RFC 3986 section 5.2.4 says what `.` and `..` mean, and `%2e` is `.`.
 *
 * **Only unreserved escapes are decoded, and one at a time.** Any other escape stays as
 * written (`%2F` is not a slash here, and `%20` is not a space), and so does a `%` that is not
 * the start of an escape. That is also why this cannot fail the way `decodeURIComponent` does
 * on a path cut in the middle of an escape (`%E0%A4%A`): there is no decoding step to throw,
 * and what is left undecoded cannot spell the name of an address, which is made of letters.
 * So a path that a whole-path decoder would refuse is not logged raw for that reason: the
 * address in front of the break is read as usual, and its token is redacted. A double-escaped
 * letter is not that letter: `%2567` is left as written, because `%25` is a `%`, which is not
 * unreserved.
 *
 * **Two readings, because `..` can hide a token.** `/g/<t>/..` reaches the gallery page, and
 * resolved it is `/g`, with no token left to find. So the path is read twice, once with the
 * parent segments left in and once resolved (`/x/../g/<t>` is `/g/<t>` to a proxy that
 * resolves it), and an address found in either is redacted.
 *
 * What this does not do is guess at spellings no router reads as the address: a backslash,
 * `%2F` for a slash, a `;parameter` or a NUL. Express sends every one of those to the client
 * fallback, never to a token handler.
 */
const readingsOf = (path: string): readonly string[] => {
  const decoded = path
    .replace(/%([0-9A-Fa-f]{2})/g, (escape: string, hex: string) => {
      const character = String.fromCharCode(Number.parseInt(hex, 16))
      return UNRESERVED.test(character) ? character : escape
    })
    .replace(/\/{2,}/g, '/')
  return [withoutDotSegments(decoded, false), withoutDotSegments(decoded, true)]
}

/**
 * The request path as it may be logged: a link's token written as `:token`.
 *
 * That token is the credential itself — whoever reads a gallery's reads the album, whoever
 * reads a reset link's chooses the account's password, whoever reads an invitation's chooses
 * the password of an account that does not exist yet — and a log line is read by whoever
 * operates the box and by whatever ships its logs, long after the link was sent. Every
 * other path is logged as it is, in the spelling it came in.
 *
 * The match is made on the normalised readings, and a path that carries a token is logged in
 * the reading that matched, so `//g/<t>`, `/%67/<t>` and `/g/./<t>` are all `/g/:token`.
 */
export const loggablePath = (path: string): string => {
  for (const reading of readingsOf(path)) {
    if (MAIL_STOP_IN_PATH.test(reading)) return reading.replace(MAIL_STOP_IN_PATH, '$1/:token')
    if (TOKEN_IN_PATH.test(reading)) return reading.replace(TOKEN_IN_PATH, '$1/:token')
  }
  return path
}

/**
 * Attaches a request id and a child logger before anything else runs.
 *
 * The id is echoed in the `X-Request-Id` response header and appears on every log line
 * for the request, so a host who reports "the upload failed at about nine" can be
 * answered from the logs. 1.0 logged with `console.log` and interpolated strings, so
 * there was nothing to correlate on at all.
 */
export const requestContext =
  (logger: Logger): RequestHandler =>
  (req, res, next) => {
    // A client-supplied id is accepted only in a bounded, safe form: it is useful
    // behind a proxy that already generates one, and it must not be able to inject
    // newlines into a log line or unbounded text into memory.
    const supplied = req.get('x-request-id')
    const requestId =
      supplied !== undefined && /^[A-Za-z0-9_-]{1,64}$/.test(supplied) ? supplied : randomUUID()

    res.setHeader('x-request-id', requestId)
    req.context = {
      requestId,
      logger: logger.child({ requestId, method: req.method, path: loggablePath(req.path) }),
    }
    next()
  }

/**
 * A zod failure describes which fields were wrong, without echoing their values.
 *
 * docs/API.md §1 promises "up to ten offending **paths**", so a path is named once however
 * many rules it broke. That was nearly always true under zod 3 and stopped being true
 * under zod 4, which keeps running the length rules on a value of the wrong type (`[]` for
 * a name is an `invalid_type` *and* a `too_small`): `name, name`, with a slot of the ten
 * spent on the repeat.
 *
 * A key is stringified rather than joined as it comes: zod 4 types a path as `PropertyKey[]`,
 * and `join` throws on a symbol. No JSON body or query string can carry one, which is the
 * only reason this has never been reachable.
 */
const fromZodError = (error: ZodError): DomainError =>
  DomainError.invalid('request.invalid', {
    fields: [
      ...new Set(
        error.issues
          .map((issue) => issue.path.map((key) => String(key)).join('.'))
          .filter((path) => path.length > 0),
      ),
    ]
      .slice(0, 10)
      .join(', '),
  })

/**
 * The last middleware. Everything that throws ends up here.
 *
 * Two rules:
 * - A `DomainError` is the expected shape and is returned as-is, at its mapped status.
 * - Anything else is a bug. It is logged in full, with the request id and the stack
 *   trace, and answered with an opaque 500. A stack trace, a SQL fragment or a
 *   filesystem path must never reach a guest's phone — but it belongs in the log
 *   whatever the environment, production included (P4-06 / docs/SECURITY.md A-36),
 *   because that response is always the same opaque 500 and an operator reading the log
 *   is the only reader left who can be told where the bug actually is.
 */
export const errorHandler = (): ErrorRequestHandler => (error, req, res, _next) => {
  const logger = req.context?.logger

  if (error instanceof ZodError) {
    sendError(res, fromZodError(error))
    return
  }

  if (DomainError.is(error)) {
    // A 5xx from the domain still means something went wrong internally, so it is
    // logged at error level; a 4xx is the client's problem and only worth debug.
    const status = statusForKind(error.kind)
    const payload = { code: error.code, kind: error.kind, status }
    if (status >= 500) logger?.error('request failed', payload)
    else logger?.debug('request rejected', payload)

    sendError(res, error)
    return
  }

  // A path Express could not decode: the client's mistake, not ours. Logged as that, and
  // with nothing from the error itself — see `isUndecodablePath` for why not its message.
  if (isUndecodablePath(error)) {
    logger?.debug('request rejected', { code: 'request.invalid', kind: 'invalid', status: 400 })
    // An address whose last segment is a credential goes out with the headers the page it
    // names would have had, refusal included: the router refused before the handler that
    // sets them ran. The same three as `setGalleryHeaders`, and the same test of "is this
    // address a credential's" as the log — `loggablePath` changing the path is the answer.
    if (loggablePath(req.path) !== req.path) {
      res.setHeader('Referrer-Policy', 'no-referrer')
      res.setHeader('X-Robots-Tag', 'noindex, nofollow')
      res.setHeader('Cache-Control', 'no-store')
    }
    sendError(res, DomainError.invalid('request.invalid'))
    return
  }

  // Multer's own errors arrive as plain Errors with a `code`.
  if (isMulterError(error)) {
    sendError(res, multerToDomain(error))
    return
  }

  // `express.json` refuses a body before any route runs, and its failures are the
  // client's problem: a body over the limit, or one that is not JSON at all. Left
  // untranslated they fall through to the opaque 500 below, which tells a client with
  // a bad body that the server is broken and files every one of them in the error log,
  // so a burst of malformed requests reads exactly like an outage.
  const bodyFailure = bodyParserToDomain(error)
  if (bodyFailure !== null) {
    logger?.debug('request body rejected', { code: bodyFailure.code, kind: bodyFailure.kind })
    sendError(res, bodyFailure)
    return
  }

  // The client hung up before its request had all arrived: an upload cancelled on a phone, a
  // tab closed under it. multer then fails with a plain `Request aborted` / `Request closed`
  // that is no bug of ours, and nobody is left to read an answer. Logged as what it is, at
  // `info`: as an `error` it counted towards the operator's outage alert (08/12/2026).
  if (clientLeftMidRequest(req)) {
    logger?.info('request abandoned by client', {
      error: error instanceof Error ? error.message : String(error),
    })
    res.destroy()
    return
  }

  logger?.error('unhandled error', {
    error: error instanceof Error ? error.message : String(error),
    // In production too (P4-06 / docs/SECURITY.md A-36): a stack trace never reaches
    // the client — the response below is always the opaque 500 — so keeping it out of
    // the log as well just means an operator reads a message with nowhere in the code
    // it came from. This is the structured field a log shipper indexes and forwards.
    stack: error instanceof Error ? error.stack : undefined,
  })

  if (res.headersSent) {
    // A failure part-way through a streamed response — a ZIP export, an SSE frame.
    // The status is long gone; destroying the socket is the only honest signal that
    // the body is incomplete.
    res.destroy()
    return
  }

  sendErrorAt(
    res,
    500,
    DomainError.unexpected('server.unexpected', { requestId: req.context?.requestId ?? '' }),
  )
}

/**
 * The connection is gone and the request never fully arrived. Both halves: a request whose
 * body was complete stays a bug when a handler throws, even if its client has left since.
 */
const clientLeftMidRequest = (req: Request): boolean => req.destroyed && !req.complete

/**
 * The router's refusal to decode a path: `/api/events/%E0%A4%A/wall`, `/g/%E0%A4%A`.
 *
 * Express decodes a route parameter or a wildcard itself, before any handler runs, with
 * `decodeURIComponent`. When that throws, the router stamps the `URIError` with
 * `status: 400` and passes it on. A request whose path is not valid percent-encoding is
 * the client's mistake — a link cut in the middle of an escape — so it is a
 * `400 request.invalid`, the answer a body that is not JSON already gets.
 *
 * **Recognised by both**, the class and the `400` the router stamped. A `URIError` on its
 * own is also what a handler of ours gets from calling `decodeURIComponent` on a header, and
 * that is a bug here: it has no `status`, so it stays the opaque 500 with its stack in the
 * log. The same care as `bodyParserToDomain` takes, from the other side.
 *
 * **Nothing from the error is ever logged or sent.** Its message is `Failed to decode param
 * '<the raw parameter>'`, and on a gallery, invitation or password-reset path the parameter
 * is the credential: a link cut half way through an escape (`/g/<token>%E2%80`) used to put
 * the whole token into the error log through exactly this line. `loggablePath` hides the
 * token in the path binding, and this is what keeps it out of the message.
 */
export const isUndecodablePath = (error: unknown): boolean =>
  error instanceof URIError && (error as { status?: unknown }).status === 400

/**
 * A router-level error middleware that answers **the router's own refusal to decode a path**
 * with `answer`, and hands every other error on untouched.
 *
 * For a surface whose dead links must all look alike (a gallery token, an invitation token): the
 * error handler would say `400 request.invalid` to any other address, and here that would be a
 * second answer for a token. `isUndecodablePath` is the test, so a `URIError` of ours in a
 * handler above, or an error a library stamped 400, stays a bug: a 500 with its line in the log.
 */
export const answerUndecodablePath =
  (answer: (res: Response) => void): ErrorRequestHandler =>
  (error, _req, res, next) => {
    if (!isUndecodablePath(error)) {
      next(error)
      return
    }
    answer(res)
  }

/**
 * body-parser's own refusals, recognised by the `type` it stamps on every one of them.
 *
 * Recognised by `type` rather than by `status`: `status` is set by `http-errors` on
 * anything a library chose to throw with one, so keying on it would quietly re-map a
 * genuine internal failure from some other dependency into a 4xx and hide a bug.
 *
 * `entity.too.large` is a deliberate limit stopping the action, which is the
 * `quotaExceeded` kind (413). Everything else here is a body that could not be parsed
 * into valid values, which is `invalid` (400) — including `request.aborted`, where the
 * client has already gone and only the log line matters.
 */
const BODY_PARSER_TYPES: ReadonlyMap<string, () => DomainError> = new Map([
  ['entity.too.large', () => DomainError.quotaExceeded('request.tooLarge')],
  ['entity.parse.failed', () => DomainError.invalid('request.invalid')],
  ['entity.verify.failed', () => DomainError.invalid('request.invalid')],
  ['charset.unsupported', () => DomainError.invalid('request.invalid')],
  ['encoding.unsupported', () => DomainError.invalid('request.invalid')],
  ['parameters.too.many', () => DomainError.invalid('request.invalid')],
  ['request.aborted', () => DomainError.invalid('request.invalid')],
  ['request.size.invalid', () => DomainError.invalid('request.invalid')],
  ['stream.encoding.set', () => DomainError.invalid('request.invalid')],
  ['stream.not.readable', () => DomainError.invalid('request.invalid')],
])

/**
 * A compressed body that does not decompress: garbage under `Content-Encoding: gzip`, or a stream
 * cut short. body-parser passes zlib's own error on with no `type`, so it is known by the two
 * things it does carry: the `400` body-parser stamped on it, and zlib's code for **bad data**. Both,
 * as for `isUndecodablePath`: an inflate of ours that fails has no status and stays a bug, and so
 * does a decompressor that ran out of memory, whatever stamped it.
 */
const BAD_COMPRESSED_DATA =
  /^(Z_DATA_ERROR|Z_BUF_ERROR|Z_NEED_DICT|ERR__ERROR_FORMAT_|ZSTD_error_(?!memory))/

const isUndecompressableBody = (error: Error): boolean => {
  const { status, code } = error as { status?: unknown; code?: unknown }
  return status === 400 && typeof code === 'string' && BAD_COMPRESSED_DATA.test(code)
}

const bodyParserToDomain = (error: unknown): DomainError | null => {
  if (!(error instanceof Error)) return null
  if (isUndecompressableBody(error)) return DomainError.invalid('request.invalid')
  const type: unknown = (error as { type?: unknown }).type
  if (typeof type !== 'string') return null
  return BODY_PARSER_TYPES.get(type)?.() ?? null
}

interface MulterLikeError extends Error {
  readonly code: string
}

const MULTER_CODES = new Set([
  'LIMIT_FILE_SIZE',
  'LIMIT_FILE_COUNT',
  'LIMIT_UNEXPECTED_FILE',
  'LIMIT_PART_COUNT',
  'LIMIT_FIELD_COUNT',
  'LIMIT_FIELD_KEY',
  'LIMIT_FIELD_VALUE',
  // Not limits: a part with no name, and a field name that cannot be read as one.
  'MISSING_FIELD_NAME',
  'INVALID_FIELD_NAME',
])

const isMulterError = (error: unknown): error is MulterLikeError =>
  error instanceof Error &&
  'code' in error &&
  typeof (error as { code?: unknown }).code === 'string' &&
  MULTER_CODES.has((error as { code: string }).code)

/**
 * Multer rejects an oversized upload before any of our code runs, so its errors have
 * to be translated here rather than in the upload use case.
 */
const multerToDomain = (error: MulterLikeError): DomainError => {
  switch (error.code) {
    case 'LIMIT_FILE_SIZE':
      return DomainError.quotaExceeded('upload.tooLarge')
    case 'LIMIT_FILE_COUNT':
    case 'LIMIT_PART_COUNT':
      return DomainError.invalid('upload.tooManyFiles')
    case 'LIMIT_UNEXPECTED_FILE':
      return DomainError.invalid('upload.unexpectedField')
    default:
      return DomainError.invalid('upload.rejected')
  }
}
