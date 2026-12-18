import type { Request, RequestHandler } from 'express'
import type { HttpMetrics } from '../../../application/ports/httpMetrics'
import { routePatternFor } from './accessLog'

/**
 * Feeds the operator's server monitor (spec 44, section 3.2): the status and the duration of each
 * finished request, nothing else. **No address or header is ever read, and the path only to tell a static file**; the route pattern is
 * used only to decide whether the request is counted at all.
 *
 * What is not counted: the routes that take a body from a phone (a photograph, a clip, a voice message:
 * they last as long as venue Wi-Fi lets them), the event streams, which stay open for hours, the long
 * downloads (media in ranges, archives, books), the health probes and the static files of the client.
 * All would bury the median of the requests that are the server's own work.
 *
 * A request cut off by the client before an answer is not counted either (`close` without `finish`):
 * it has no status.
 */

/** The patterns, as `routePatternFor` writes them, of the requests left out. */
const UPLOAD_PATTERNS: ReadonlySet<string> = new Set([
  'POST /api/events/:eventSlug/photos',
  'POST /api/events/:eventSlug/clips',
  'POST /api/events/:eventSlug/guestbook/voice',
])

/**
 * The downloads and media reads: a photograph or a video served in ranges, an album or an export
 * archive, a book, the highlight reel, a voice message. They last as long as the reader's connection
 * and the size of the file, so they would bury the median just as the uploads do.
 */
const DOWNLOAD_PATTERNS: ReadonlySet<string> = new Set([
  'GET /api/events/:eventSlug/photos/:photoId/:variant',
  'GET /api/events/:eventSlug/album.zip',
  'GET /api/events/:eventSlug/export.zip',
  'GET /api/events/:eventSlug/best-of.zip',
  'GET /api/events/:eventSlug/highlights/reel.mp4',
  'GET /api/events/:eventSlug/book.pdf',
  'GET /api/events/:eventSlug/book-print.pdf',
  'GET /api/events/:eventSlug/book-cover.pdf',
  'GET /api/events/:eventSlug/guestbook/:entryId/voice',
  'GET /api/gallery-media/:linkId/album.zip',
  'GET /api/gallery-media/:linkId/:photoId/:variant',
])

/** The box's own liveness and readiness probes: polled every few seconds by the host, not by a person. */
const PROBE_PATTERNS: ReadonlySet<string> = new Set(['GET /api/health', 'GET /api/ready'])

/** Every route the monitor leaves out, as `METHOD pattern`. Exported so a test can hold it to the real route table. */
export const UNMEASURED_ROUTES: ReadonlySet<string> = new Set([
  ...UPLOAD_PATTERNS,
  ...DOWNLOAD_PATTERNS,
  ...PROBE_PATTERNS,
])

/**
 * Whether a finished request is one the monitor leaves out. `path` (the original URL) is read only to tell a static asset
 * (a file of the built client, which matches no route) from an unknown API address; it is not kept.
 * Exported for its test.
 */
export const isUnmeasured = (method: string, pattern: string, path = ''): boolean => {
  // Express answers HEAD from the GET handler: the same route, the same exclusion.
  const verb = method === 'HEAD' ? 'GET' : method
  if (pattern.endsWith('/stream') || UNMEASURED_ROUTES.has(`${verb} ${pattern}`)) return true
  return verb === 'GET' && pattern === '(unmatched)' && !path.startsWith('/api/')
}

export const recordHttpMetrics = (
  metrics: HttpMetrics,
  nowMs: () => number = () => performance.now(),
): RequestHandler => {
  return (req: Request, res, next) => {
    const started = nowMs()
    res.on('finish', () => {
      if (isUnmeasured(req.method, routePatternFor(req), req.originalUrl)) return
      metrics.record(res.statusCode, nowMs() - started)
    })
    next()
  }
}
