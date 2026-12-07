import type { Response } from 'express'
import type { DomainError, DomainErrorKind } from '../../../domain/shared/errors'
import type { Result } from '../../../domain/shared/result'

/**
 * The single place a domain failure becomes a status code.
 *
 * One table, exhaustive by construction: adding a `DomainErrorKind` without a status
 * fails to compile. 1.0 chose a status at each of forty-odd call sites, which is why
 * the same class of failure answered 400 in one route, 500 in another, and a redirect
 * in a third.
 *
 * **The exceptions, which write their own status and are the only ones** (HTTP-M-14; a rate
 * limiter, a guard and every route go through `sendError`, including each 429, so that the
 * `Retry-After` section 1 of docs/API.md promises is written in one place):
 *
 * - `416` for a `Range` that cannot be satisfied (`mediaRoutes.ts`): a property of one
 *   representation and the header that asked for it, not a class of business failure, so
 *   `DomainErrorKind` has no member for it;
 * - `503` for "not ready" (`healthRoutes.ts`, `/api/ready`, whose body also carries the state of
 *   each dependency) and for a stream the box cannot take (`rateLimit.ts`, `streamRoutes.ts`):
 *   a correct answer about a temporary state, for which the kind that carries the code maps to 500;
 * - `202` for a password-reset request (`authRoutes.ts`): the same empty answer for every
 *   address, by design;
 * - the unmatched `/api` path's `404` (`server.ts`), which answers before any use case.
 */
const STATUS_BY_KIND: Readonly<Record<DomainErrorKind, number>> = {
  invalid: 400,
  unauthenticated: 401,
  forbidden: 403,
  notFound: 404,
  conflict: 409,
  gone: 410,
  timedOut: 408,
  quotaExceeded: 413,
  rateLimited: 429,
  unexpected: 500,
}

export const statusForKind = (kind: DomainErrorKind): number => STATUS_BY_KIND[kind]

export interface ErrorBody {
  readonly error: {
    readonly code: string
    readonly message: string
    readonly details: Readonly<Record<string, string | number | boolean>>
  }
}

/**
 * The wire shape of every failure.
 *
 * `message` is for a developer reading a log or a network tab; the client renders
 * French chosen from `code`. It never carries a stack trace, a SQL fragment, a
 * filesystem path or personal data — the error handler logs those instead, against the
 * request id.
 */
export const errorBody = (error: DomainError): ErrorBody => ({
  error: {
    code: error.code,
    message: error.message,
    details: error.details,
  },
})

/**
 * A refusal that says when to come back writes the header that says so.
 *
 * Any error whose details carry `retryAfterSeconds` gets a `Retry-After`, rather than
 * each route remembering to set one. The detail is minted where the decision is made —
 * `src/domain/clips/clipQueue.ts` computes both the code and the wait from the queue's
 * depth — so the number in the body and the number in the header cannot drift apart.
 *
 * It matters most for the case it was written for. A full transcode queue is a `429` that
 * clears in ninety seconds; without a `Retry-After` a client either gives up or retries
 * immediately, and twenty clients retrying immediately is a second flood on top of the
 * first.
 */
const retryAfterSeconds = (error: DomainError): number | null => {
  const value = error.details['retryAfterSeconds']
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.ceil(value) : null
}

/**
 * The `res.locals` key that carries a refused request's error code to the access log.
 *
 * The access line is the only line a 4xx writes at the default level: the error handler logs
 * a client's mistake at `debug`, which production does not keep. Without the code, an
 * operator reading `POST /api/events 400` nine times in a row cannot tell a refused custom
 * address from a malformed body (prod, 06/12/2026). The code is the stable wire string the
 * client already receives in the body, never a detail, so it adds nothing personal to the log.
 */
export const ERROR_CODE_LOCAL = 'errorCode'

/**
 * A failure sent at a status the caller chose rather than the one its kind maps to: a 503
 * while a worker is not ready, a 416 for a range past the end. Records the code for the
 * access log like {@link sendError}, which every other failure goes through.
 */
export const sendErrorAt = (res: Response, status: number, error: DomainError): void => {
  res.locals[ERROR_CODE_LOCAL] = error.code
  res.status(status).json(errorBody(error))
}

export const sendError = (res: Response, error: DomainError): void => {
  const retry = retryAfterSeconds(error)
  if (retry !== null) res.setHeader('Retry-After', String(retry))
  sendErrorAt(res, statusForKind(error.kind), error)
}

export const sendNoContent = (res: Response): void => {
  res.status(204).end()
}

export const sendJson = <T>(res: Response, body: T, status = 200): void => {
  res.status(status).json(body)
}

/**
 * Unwraps a use case's `Result` into a response.
 *
 * Every controller ends in this, so the success shape is the only thing a route
 * decides and the failure shape cannot vary between routes.
 */
export const sendResult = <T>(
  res: Response,
  result: Result<T, DomainError>,
  onSuccess: (res: Response, value: T) => void,
): void => {
  if (!result.ok) {
    sendError(res, result.error)
    return
  }
  onSuccess(res, result.value)
}

/** For a use case whose success carries nothing worth returning. */
export const sendResultNoContent = (res: Response, result: Result<unknown, DomainError>): void => {
  sendResult(res, result, (response) => sendNoContent(response))
}
