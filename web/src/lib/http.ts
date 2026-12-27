/**
 * The transport every request for data goes through: JSON over `fetch` (an upload goes
 * over `XMLHttpRequest` instead, for its progress events), credentials, the CSRF header,
 * and an `ApiError` for a refusal.
 *
 * Components receive data through a hook, and a hook calls a method of `Api`
 * (`web/src/lib/api/client.ts`), which calls this. That is what lets a component test
 * inject a fake `Api` instead of stubbing a global. Three callers of `fetch` are not
 * requests for data and do not come through here: the outbox replaying a queued upload
 * (`lib/offline/fetchSender.ts`), the app shell cache (`lib/pwa/appShell.ts`) and the
 * service worker.
 */

import { CSRF_COOKIE, CSRF_HEADER } from './offline/names'
import { announceSessionExpired, AUTH_REQUIRED_CODE } from './sessionExpiry'

export interface ApiErrorBody {
  readonly error: {
    readonly code: string
    readonly message?: string
    readonly details?: Readonly<Record<string, unknown>>
  }
}

/**
 * A failure the server described, carrying the stable machine code and nothing else.
 *
 * **`message` is the code, deliberately.** The transport has no locale, and reaching for
 * one here would make the one module that wraps `fetch` depend on the copy tables and on
 * React's context. So this class carries what the wire said and nothing else, the caller
 * resolves `code` against the table it already holds, and `message` is what a developer
 * sees in a stack trace — the same split the server itself makes between `error.code` and
 * `error.message`.
 *
 * Where the resolution happens is the caller's choice. `useMyPhotos` keeps the code and
 * composes the sentence at render, so a guest who changes language reads a refusal in the
 * language they chose. `useJoin` and `useUploadQueue` resolve where the failure is
 * *caught* and keep a finished sentence in state, so a guest who changes language while a
 * failed upload is on screen keeps the old sentence until the next attempt. Known, and
 * left: carrying the code through those state shapes to re-word a message nobody is
 * reading is not worth it.
 */
export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly details: Readonly<Record<string, unknown>>

  constructor(status: number, code: string, details: Readonly<Record<string, unknown>> = {}) {
    super(code)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }

  /** A dropped connection mid-upload, which the guest surface must offer to retry. */
  static network(): ApiError {
    return new ApiError(0, 'network')
  }

  get isNetwork(): boolean {
    return this.status === 0
  }

  get isUnauthenticated(): boolean {
    return this.status === 401
  }

  get isForbidden(): boolean {
    return this.status === 403
  }

  /**
   * Retrying will not help: the request itself is wrong. Not a `429`, nor a `408` (the box stopped
   * waiting for a body that had stopped arriving).
   */
  get isClientFault(): boolean {
    return this.status >= 400 && this.status < 500 && this.status !== 429 && this.status !== 408
  }
}

/**
 * Whether a thrown value is the browser reporting an abort: `fetch` and a `play()` that
 * `pause()` cut short both reject with a `DOMException` named `AbortError`.
 *
 * An abort is the caller's own doing — an effect's cleanup (StrictMode mounts twice), an
 * unmounted screen, a row the guest removed — so a catch that would report a failure of a
 * request or a `play()` asks this first and returns when it is true. It is the one spelling of
 * the question "is this error an abort?" (`errorHelpers.guard.test.ts`); a hook that already
 * holds its own `AbortController` may also look at `signal.aborted`, which asks a different
 * one. A `DOMException` with another name (a `NotAllowedError` from `play()`) is a refusal,
 * and a plain `Error` that merely carries the name is not the browser's.
 */
export const isAbortError = (cause: unknown): boolean =>
  cause instanceof DOMException && cause.name === 'AbortError'

/**
 * A thrown value as an `Error`, for state that holds one.
 *
 * Anything can be thrown, and a hook that keeps the failure in state types it as `Error`
 * so a screen can branch on its presence. A string or an object is wrapped rather than
 * cast, so what reaches the state is always a real `Error` (a string becomes its message;
 * an object becomes `[object Object]`, which is why a caller that needs the detail keeps
 * the cause as well).
 */
export const asError = (cause: unknown): Error =>
  cause instanceof Error ? cause : new Error(String(cause))

const isApiErrorBody = (value: unknown): value is ApiErrorBody => {
  if (typeof value !== 'object' || value === null) return false
  const candidate = (value as { error?: unknown }).error
  if (typeof candidate !== 'object' || candidate === null) return false
  return typeof (candidate as { code?: unknown }).code === 'string'
}

/**
 * Double-submit CSRF.
 *
 * The server sets a readable `es_csrf` cookie and requires its value echoed in this
 * header on every state-changing request. `SameSite=Lax` alone is not enough here: it
 * still permits a cross-site top-level POST, and the guest surface is reached by
 * scanning a QR code, so a guest's browser follows links from outside the app as a
 * matter of course.
 *
 * The token is read from `document.cookie` per request and never cached, which is what
 * makes the server's rotation on login and on logout invisible here: whatever the
 * cookie holds at the moment a request is built is what goes in the header. See
 * {@link isStaleCsrf} for the one interleaving that still needs handling.
 */
/** The two codes the server's CSRF gate answers with. */
const CSRF_REFUSALS = new Set(['request.csrfMissing', 'request.csrfMismatch'])

const readCookie = (name: string): string | null => {
  for (const part of document.cookie.split('; ')) {
    const separator = part.indexOf('=')
    if (separator === -1) continue
    if (part.slice(0, separator) === name) {
      return decodeURIComponent(part.slice(separator + 1))
    }
  }
  return null
}

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

const headersFor = (
  method: string,
  body: unknown,
  csrfToken?: string,
  extra?: Readonly<Record<string, string>>,
): HeadersInit => {
  // A header of the caller's own (a guest's reply token, spec 30) goes first: it never overrides ours.
  const headers: Record<string, string> = { ...extra, accept: 'application/json' }
  if (body !== undefined && !(body instanceof FormData)) {
    headers['content-type'] = 'application/json'
  }
  if (MUTATING.has(method)) {
    const token = csrfToken ?? readCookie(CSRF_COOKIE)
    if (token !== null) headers[CSRF_HEADER] = token
  }
  return headers
}

const buildUrl = (path: string, query?: Readonly<Record<string, string | number | undefined>>) => {
  if (!query) return path
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) search.set(key, String(value))
  }
  const serialised = search.toString()
  return serialised.length > 0 ? `${path}?${serialised}` : path
}

/**
 * What a finished response says, from its status and its body text: the value, or the
 * `ApiError` it amounts to. The one reading of an answer, for `fetch` and for the upload's
 * `XMLHttpRequest` alike, so the two cannot disagree about what a body means.
 *
 * `onAuthRequired` is told of the server's "no valid session" answer. Only the JSON path passes
 * one: an upload is a guest's and never carries a console session.
 */
const settle = <T>(status: number, text: string, onAuthRequired?: () => void): T => {
  let payload: unknown
  try {
    payload = text.length > 0 ? JSON.parse(text) : undefined
  } catch {
    // A proxy error page or a truncated response, whatever the status was. Never
    // surface the raw body: it may be an HTML page or, behind a misconfigured proxy,
    // someone else's response.
    throw new ApiError(status, 'unknown')
  }

  if (status < 200 || status >= 300) {
    if (isApiErrorBody(payload)) {
      // Only the server's "no valid session" answer. A wrong password at the sign-in form is a
      // 401 too (`auth.invalidCredentials`) and is not an expiry.
      if (status === 401 && payload.error.code === AUTH_REQUIRED_CODE) onAuthRequired?.()
      throw new ApiError(status, payload.error.code, payload.error.details ?? {})
    }
    throw new ApiError(status, 'unknown')
  }

  return payload as T
}

const parse = async <T>(response: Response): Promise<T> => {
  if (response.status === 204) return undefined as T
  const text = await response.text()
  try {
    return settle<T>(response.status, text, announceSessionExpired)
  } catch (cause) {
    throw withRetryAfter(response, cause)
  }
}

/** A refusal that came with a `Retry-After` carries it: see {@link RETRY_AFTER_DETAIL}. */
const withRetryAfter = (response: Response, cause: unknown): unknown => {
  const wait = retryAfterOf(response)
  if (!(cause instanceof ApiError) || wait === null) return cause
  return new ApiError(cause.status, cause.code, { ...cause.details, [RETRY_AFTER_DETAIL]: wait })
}

/**
 * How long a plain JSON request may take, end to end (the response body included), before it
 * is given up as a network failure.
 *
 * Absolute on purpose, and only for a JSON body: these are a few kilobytes, so a request that has
 * not finished in half a minute is not slow, it is stuck (a captive portal, a proxy that accepts
 * the connection and never answers). Without a ceiling the promise never settles, `useLoader`
 * stays `loading` for ever and the guest stares at a spinner.
 *
 * A `FormData` body sent through `fetch` (a host's venue photo or logo, up to the upload size limit)
 * gets {@link MULTIPART_REQUEST_TIMEOUT_MS} instead: a host on a slow venue uplink must be allowed
 * to finish it. `fetch` has no upload-progress event, so no stall guard fits; the guest's own
 * uploads, which do have one, go through `upload`.
 */
export const JSON_REQUEST_TIMEOUT_MS = 30_000

/**
 * The absolute ceiling of a multipart request sent through `fetch`: ten minutes, which is
 * a 25 MB photo at about 350 kbit/s. Long enough that no live connection is cut, short enough that
 * a stuck one (a captive portal, a proxy that never answers) ends in a network failure rather than
 * a spinner for ever.
 */
export const MULTIPART_REQUEST_TIMEOUT_MS = 600_000

/**
 * How long an upload may go without a single byte moving before it is given up.
 *
 * An inactivity budget, reset by every progress event, and never a total one: a photo on bad
 * venue Wi-Fi can be slow and still be progressing, and cutting it at a fixed duration would
 * lose exactly the guests the outbox exists for.
 */
export const UPLOAD_STALL_MS = 60_000

/**
 * How long the server may take to answer once the last byte has left the phone.
 *
 * The upload is over by then, so this is not the guest's connection being slow: it is the
 * server decoding, shrinking and storing the file (a short clip is transcoded). Longer than the
 * stall budget for that reason.
 */
export const UPLOAD_RESPONSE_WAIT_MS = 180_000

interface RequestOptions {
  body?: unknown
  query?: Readonly<Record<string, string | number | undefined>>
  signal?: AbortSignal
  /** The token to send instead of the one `document.cookie` holds: a retry's, see {@link echoedToken}. */
  csrfToken?: string
  /** Extra request headers: a secret that must not travel in a path or a query. */
  headers?: Readonly<Record<string, string>>
}

const send = async <T>(method: string, path: string, options: RequestOptions): Promise<T> => {
  // Assembled conditionally rather than with `undefined` values: under
  // `exactOptionalPropertyTypes` an explicit `body: undefined` is not the same as an
  // absent one, and `RequestInit` does not accept it.
  const init: RequestInit = {
    method,
    // Session cookie for a host, device-token cookie for a guest.
    credentials: 'same-origin',
    headers: headersFor(method, options.body, options.csrfToken, options.headers),
    ...(options.body === undefined
      ? {}
      : {
          body: options.body instanceof FormData ? options.body : JSON.stringify(options.body),
        }),
  }

  // One controller of our own, fed by the caller's signal and by the deadline, so the two are
  // told apart: the caller's abort is theirs and stays an `AbortError`, the deadline is a
  // network failure. `AbortSignal.timeout` is not used because fake timers cannot reach it.
  const controller = new AbortController()
  let timedOut = false
  const onCallerAbort = () => controller.abort()
  if (options.signal?.aborted) controller.abort()
  else options.signal?.addEventListener('abort', onCallerAbort, { once: true })
  const deadline = setTimeout(
    () => {
      timedOut = true
      controller.abort()
    },
    options.body instanceof FormData ? MULTIPART_REQUEST_TIMEOUT_MS : JSON_REQUEST_TIMEOUT_MS,
  )

  try {
    let response: Response
    try {
      response = await fetch(buildUrl(path, options.query), { ...init, signal: controller.signal })
    } catch (cause) {
      if (timedOut) throw ApiError.network()
      // An aborted request is the caller's own doing, not a network failure to report.
      if (isAbortError(cause)) throw cause
      throw ApiError.network()
    }
    // The body is read under the same deadline: a response that stops mid-way is as stuck
    // as one that never began.
    return await parse<T>(response)
  } catch (cause) {
    if (timedOut && isAbortError(cause)) throw ApiError.network()
    throw cause
  } finally {
    clearTimeout(deadline)
    options.signal?.removeEventListener('abort', onCallerAbort)
  }
}

/**
 * Whether this refusal is the one a retry fixes.
 *
 * Reading the cookie and sending the request are not one atomic step: `headersFor`
 * reads `document.cookie` synchronously, and the browser attaches its own `Cookie`
 * header later, when it actually builds the request. A response that rotates `es_csrf`
 * — a login or a logout completing in another tab, or alongside a queued mutation —
 * can land in between, and then the header carries the old token while the cookie
 * carries the new one. The server calls that `request.csrfMismatch` and the French copy
 * for it tells the user the page has expired, which is both confusing and wrong: only
 * the token moved.
 *
 * Retrying is safe here in a way it is not for other 4xx, and that is a property of the
 * server rather than a hope: `requireCsrfToken` is mounted on `/api` ahead of every
 * router (`src/interface/http/server.ts`), so a refusal carrying one of these two codes
 * proves the request reached no route and changed nothing. Any other status may have
 * been produced after work was done and is never repeated.
 *
 * Only for mutations, because only a mutation carries the header at all.
 */
const isStaleCsrf = (method: string, cause: unknown): boolean =>
  MUTATING.has(method) &&
  cause instanceof ApiError &&
  cause.status === 403 &&
  CSRF_REFUSALS.has(cause.code)

/**
 * The token the server named in a `request.csrfMismatch` refusal: the one in the cookie jar,
 * which is what the gate compared the header against.
 *
 * `document.cookie` can lag the jar. WebKit does it after a service-worker fetch of the
 * shell: the jar took a token the server minted for a request that carried no cookie, the page
 * kept reading the old one, and a retry that re-read `document.cookie` sent the refused header
 * a second time (webkit-mobile e2e: guest join, host logo upload, password reset). Only a
 * mismatch carries one — a missing token has nothing to echo — and anything but a non-empty
 * string is ignored, so the retry then falls back to the cookie as before.
 */
const echoedToken = (cause: unknown): string | undefined => {
  if (!(cause instanceof ApiError) || cause.code !== 'request.csrfMismatch') return undefined
  const token = cause.details['csrfToken']
  return typeof token === 'string' && token.length > 0 ? token : undefined
}

const request = async <T>(
  method: string,
  path: string,
  options: RequestOptions = {},
): Promise<T> => {
  try {
    return await send<T>(method, path, options)
  } catch (cause) {
    if (!isStaleCsrf(method, cause)) throw cause
    // Once, never in a loop. The second attempt carries the token the server named, or
    // else whatever the rotation left in `document.cookie`; if that is refused too then the
    // token really is missing or stale — a tab open all evening, a proxy that dropped the
    // cookie — and "reload the page" is the right advice after all.
    const fresh = echoedToken(cause)
    return await send<T>(
      method,
      path,
      fresh === undefined ? options : { ...options, csrfToken: fresh },
    )
  }
}

export interface UploadProgress {
  readonly loaded: number
  readonly total: number
  readonly percent: number
}

/**
 * A multipart upload with progress, over `XMLHttpRequest`.
 *
 * `fetch` still has no upload-progress event in any shipping browser, and a guest on
 * congested venue Wi-Fi sending four photos needs to see that something is happening —
 * a spinner with no movement is indistinguishable from a hang, and they will re-tap.
 *
 * Repeated once on a stale CSRF token, like {@link request}. This note used to say the
 * interleaving cannot arise here because a guest never logs in or out. A WebKit trace from CI
 * disproved it: after a `reload()` the page read `es_csrf` as one value while the browser's
 * cookie jar already held the one the server issued to the cookie-less reload, and the upload
 * was refused with "this page has expired" (best-of.spec.ts, webkit-mobile, 2026-11-06). The
 * gate that refuses it sits ahead of every route, so nothing was stored and repeating is safe;
 * the cost is one more push of the file, paid only on a refusal that used to cost the guest the
 * photo.
 */
const sendUpload = <T>(
  path: string,
  form: FormData,
  handlers: {
    onProgress?: (progress: UploadProgress) => void
    signal?: AbortSignal
    /** Extra request headers: the rehearsal's `X-Test-Token` (spec 38). */
    headers?: Readonly<Record<string, string>>
  } = {},
  csrfToken?: string,
): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', path)
    xhr.withCredentials = true
    xhr.setRequestHeader('accept', 'application/json')
    for (const [name, value] of Object.entries(handlers.headers ?? {}))
      xhr.setRequestHeader(name, value)
    const csrf = csrfToken ?? readCookie(CSRF_COOKIE)
    if (csrf !== null) xhr.setRequestHeader(CSRF_HEADER, csrf)

    // Inactivity, not duration: re-armed by every progress event, so a slow upload that keeps
    // moving is never cut, and an upload that has stopped is released instead of hanging the
    // spinner and the outbox's drain for ever.
    let stalled = false
    let watchdog: ReturnType<typeof setTimeout> | undefined
    const arm = (afterMs: number) => {
      clearTimeout(watchdog)
      watchdog = setTimeout(() => {
        stalled = true
        xhr.abort()
      }, afterMs)
    }
    const disarm = () => clearTimeout(watchdog)

    xhr.upload.addEventListener('progress', (event) => {
      arm(UPLOAD_STALL_MS)
      if (!event.lengthComputable) return
      handlers.onProgress?.({
        loaded: event.loaded,
        total: event.total,
        percent: Math.round((event.loaded / event.total) * 100),
      })
    })
    // Everything has left the phone: from here the wait is the server's, not the network's.
    xhr.upload.addEventListener('load', () => arm(UPLOAD_RESPONSE_WAIT_MS))

    xhr.addEventListener('load', () => {
      disarm()
      try {
        resolve(settle<T>(xhr.status, xhr.responseText))
      } catch (error) {
        reject(error)
      }
    })

    xhr.addEventListener('error', () => {
      disarm()
      reject(ApiError.network())
    })
    xhr.addEventListener('abort', () => {
      disarm()
      reject(stalled ? ApiError.network() : new DOMException('Upload aborted', 'AbortError'))
    })

    if (handlers.signal) {
      const signal = handlers.signal
      if (signal.aborted) {
        // Refused here rather than through `xhr.abort()`. Per the XHR specification
        // `abort()` on a request that has not been sent fires no `abort` event and
        // leaves the object OPENED, so the old form both failed to reject and then
        // sent the photo anyway — the opposite of a cancellation.
        reject(new DOMException('Upload aborted', 'AbortError'))
        return
      }
      signal.addEventListener('abort', () => xhr.abort(), { once: true })
    }

    xhr.send(form)
    arm(UPLOAD_STALL_MS)
  })

const upload = async <T>(
  path: string,
  form: FormData,
  handlers: {
    onProgress?: (progress: UploadProgress) => void
    signal?: AbortSignal
    /** Extra request headers: the rehearsal's `X-Test-Token` (spec 38). */
    headers?: Readonly<Record<string, string>>
  } = {},
): Promise<T> => {
  try {
    return await sendUpload<T>(path, form, handlers)
  } catch (cause) {
    if (!isStaleCsrf('POST', cause)) throw cause
    // Once, never in a loop: the second attempt carries the token the server named, or else
    // re-reads `document.cookie`.
    return await sendUpload<T>(path, form, handlers, echoedToken(cause))
  }
}

/**
 * How long a photograph a guest saves may take, end to end, before it is given up as a network
 * failure (spec 24). Longer than {@link JSON_REQUEST_TIMEOUT_MS}: the body is about a megabyte,
 * on venue Wi-Fi, and the guest is looking at the button.
 */
export const SAVE_REQUEST_TIMEOUT_MS = 45_000

/**
 * The key, in an `ApiError`'s details, of what the server said to wait (the `Retry-After`
 * header of a `429` or `503`) in seconds. An `ApiError` carries what the wire said and nothing
 * else, and a header is part of what the wire said.
 */
export const RETRY_AFTER_DETAIL = 'retryAfterSeconds'

/** A file the server sent: its bytes and the name it chose for them. */
export interface DownloadedFile {
  readonly blob: Blob
  /** From `Content-Disposition`; `null` when the header is absent or carries anything odd. */
  readonly fileName: string | null
}

/**
 * The name in `Content-Disposition: attachment; filename="…"`, only when it is a plain file
 * name. The server builds it from a validated slug and a digest; anything else (a path, a
 * quote, a space) is not read, so the name cannot steer where the browser writes.
 */
const fileNameOf = (header: string | null): string | null => {
  const match =
    header === null ? null : /filename="([A-Za-z0-9][A-Za-z0-9._-]{0,127})"/u.exec(header)
  return match?.[1] ?? null
}

/** The seconds in `Retry-After`, or `null` when it is absent or is not a plain positive number. */
const retryAfterOf = (response: Response): number | null => {
  const raw = response.headers.get('Retry-After')
  if (raw === null || !/^\d{1,6}$/u.test(raw.trim())) return null
  const seconds = Number(raw)
  return seconds > 0 ? seconds : null
}

/**
 * A GET whose answer is a file, held in memory (spec 24: one photograph, about a megabyte, a
 * guest saving it from the feed). Not a JSON request: the body is bytes, and a refusal is
 * still the server's JSON error, read as an `ApiError` carrying the `Retry-After` it sent.
 *
 * Under {@link SAVE_REQUEST_TIMEOUT_MS} for the whole request, body included, and never
 * repeated: a room of phones retrying together is what the server's limits exist to prevent,
 * so whether to ask again is the caller's choice.
 */
const download = async (path: string, signal?: AbortSignal): Promise<DownloadedFile> => {
  const controller = new AbortController()
  let timedOut = false
  const onCallerAbort = () => controller.abort()
  if (signal?.aborted) controller.abort()
  else signal?.addEventListener('abort', onCallerAbort, { once: true })
  const deadline = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, SAVE_REQUEST_TIMEOUT_MS)

  try {
    let response: Response
    try {
      response = await fetch(path, {
        method: 'GET',
        credentials: 'same-origin',
        signal: controller.signal,
      })
    } catch (cause) {
      if (timedOut) throw ApiError.network()
      if (isAbortError(cause)) throw cause
      throw ApiError.network()
    }
    if (!response.ok) {
      const text = await response.text()
      try {
        settle<never>(response.status, text)
      } catch (cause) {
        throw withRetryAfter(response, cause)
      }
      throw new ApiError(response.status, 'unknown')
    }
    const blob = await response.blob()
    return { blob, fileName: fileNameOf(response.headers.get('Content-Disposition')) }
  } catch (cause) {
    if (timedOut && isAbortError(cause)) throw ApiError.network()
    throw cause
  } finally {
    clearTimeout(deadline)
    signal?.removeEventListener('abort', onCallerAbort)
  }
}

/**
 * The transport surface. Injected as a whole in tests, so a component test never
 * touches `fetch` or `XMLHttpRequest`.
 */
export interface Transport {
  get<T>(
    path: string,
    query?: Readonly<Record<string, string | number | undefined>>,
    signal?: AbortSignal,
    headers?: Readonly<Record<string, string>>,
  ): Promise<T>
  post<T>(
    path: string,
    body?: unknown,
    signal?: AbortSignal,
    headers?: Readonly<Record<string, string>>,
  ): Promise<T>
  put<T>(
    path: string,
    body?: unknown,
    signal?: AbortSignal,
    headers?: Readonly<Record<string, string>>,
  ): Promise<T>
  patch<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T>
  del<T>(
    path: string,
    signal?: AbortSignal,
    headers?: Readonly<Record<string, string>>,
    /** Rare: a DELETE that says which one (spec 30, a browser notification). */
    body?: unknown,
  ): Promise<T>
  upload<T>(
    path: string,
    form: FormData,
    handlers?: {
      onProgress?: (progress: UploadProgress) => void
      signal?: AbortSignal
      headers?: Readonly<Record<string, string>>
    },
  ): Promise<T>
  /** A GET whose answer is a file held in memory: the photograph a guest saves (spec 24). */
  download(path: string, signal?: AbortSignal): Promise<DownloadedFile>
}

export const http: Transport = {
  get: (path, query, signal, headers) =>
    request('GET', path, {
      ...(query ? { query } : {}),
      ...(signal ? { signal } : {}),
      ...(headers ? { headers } : {}),
    }),
  post: (path, body, signal, headers) =>
    request('POST', path, {
      ...(body !== undefined ? { body } : {}),
      ...(signal ? { signal } : {}),
      ...(headers ? { headers } : {}),
    }),
  put: (path, body, signal, headers) =>
    request('PUT', path, {
      ...(body !== undefined ? { body } : {}),
      ...(signal ? { signal } : {}),
      ...(headers ? { headers } : {}),
    }),
  patch: (path, body, signal) =>
    request('PATCH', path, {
      ...(body !== undefined ? { body } : {}),
      ...(signal ? { signal } : {}),
    }),
  del: (path, signal, headers, body) =>
    request('DELETE', path, {
      ...(body !== undefined ? { body } : {}),
      ...(signal ? { signal } : {}),
      ...(headers ? { headers } : {}),
    }),
  upload,
  download,
}
