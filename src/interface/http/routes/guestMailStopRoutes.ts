import express, {
  Router,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from 'express'
import { asyncHandler } from '../middleware/asyncHandler'
import { mailStopParams } from '../schemas/requestSchemas'
import type { HttpUseCases, RouteDeps } from '../useCases'

/**
 * « Ne plus recevoir » (spec 45, ADR 0030): `POST /api/i/mail-stop/:stopToken`, the one **unauthenticated** write that
 * has no CSRF token, on purpose, and what makes `List-Unsubscribe` one-click work (RFC 8058): a mail client posts
 * `List-Unsubscribe=One-Click` as a **form** from a machine that holds no cookie and has never loaded our pages.
 *
 * - **Mounted ahead of the global `requireCsrfToken`** (`server.ts`), and ahead of the session. What it can do is
 *   erase one address (the token is 256 random bits, in the mail only), so a forged request has nothing to gain, and
 *   a **GET never erases** (a virus scanner follows every link in a mail): the web page `/i/:token/stop` shows a
 *   button that posts here.
 * - **Its own body parsers** (`urlencoded` for RFC 8058's body, `json`, 1 KB each), mounted ahead of the namespace's 8 KB
 *   JSON parser, so only these apply; a body that cannot be read is a `204` too. The body is read by nobody.
 * - **`204` for every token**: malformed, unknown, already used, an address changed since. The answer tells nothing.
 * - A per-address limiter of its own (120 a minute, not the replies' budget), built once by `server.ts`. The token is in the path and masked in the logs (`loggablePath`).
 */
export interface GuestMailStopRouteDeps extends Omit<RouteDeps, 'usecases'> {
  readonly usecases: Pick<HttpUseCases, 'stopGuestMails'>
  readonly limiter: RequestHandler
}

export const guestMailStopRoutes = ({ usecases, limiter }: GuestMailStopRouteDeps): Router => {
  const router = Router()

  router.post(
    '/i/mail-stop/:stopToken',
    limiter,
    // One form field at most, small: the body is never read. Both kinds, 1 KB each; a body that cannot be read
    // (malformed JSON, too large) falls to the last handler, which answers `204` as for any other token.
    express.urlencoded({ extended: false, limit: '1kb' }),
    express.json({ limit: '1kb' }),
    asyncHandler(async (req, res) => {
      const params = mailStopParams.safeParse(req.params)
      await usecases.stopGuestMails({ stopToken: params.success ? params.data.stopToken : null })
      res.status(204).end()
    }),
    // A body the parsers refuse (an `http-errors` 4xx) is no reason to say anything: the same answer as every token.
    // Anything else (a store that failed) is a real error and goes on to the error handler.
    (error: unknown, _req: Request, res: Response, next: NextFunction) => {
      const status =
        typeof error === 'object' && error !== null && 'status' in error
          ? (error as { status: unknown }).status
          : null
      if (typeof status === 'number' && status >= 400 && status < 500) {
        res.status(204).end()
        return
      }
      next(error)
    },
  )

  return router
}
