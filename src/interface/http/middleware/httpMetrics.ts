import type { Request, RequestHandler } from 'express'
import type { HttpMetrics } from '../../../application/ports/httpMetrics'
import { routePatternFor } from './accessLog'

/**
 * Feeds the operator's server monitor (spec 44, section 3.2): the status and the duration of each
 * finished request, nothing else. **No path, no address, no header is ever read**; the route pattern is
 * used only to decide whether the request is counted at all.
 *
 * What is not counted: the routes that take a body from a phone (a photograph, a clip, a voice message:
 * they last as long as venue Wi-Fi lets them) and the event streams, which stay open for hours. Both
 * would bury the median of the requests that are the server's own work.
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

/** Whether a finished request is one the monitor leaves out. Exported for its test. */
export const isUnmeasured = (method: string, pattern: string): boolean =>
  pattern.endsWith('/stream') || UPLOAD_PATTERNS.has(`${method} ${pattern}`)

export const recordHttpMetrics = (
  metrics: HttpMetrics,
  nowMs: () => number = () => performance.now(),
): RequestHandler => {
  return (req: Request, res, next) => {
    const started = nowMs()
    res.on('finish', () => {
      if (isUnmeasured(req.method, routePatternFor(req))) return
      metrics.record(res.statusCode, nowMs() - started)
    })
    next()
  }
}
