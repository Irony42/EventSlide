import express, { Router, type RequestHandler } from 'express'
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
 * - **A `urlencoded` parser on this route only** (RFC 8058's body), next to the namespace's JSON one; the body is read
 *   by nobody.
 * - **`204` for every token**: malformed, unknown, already used, an address changed since. The answer tells nothing.
 * - A per-address limiter, built once by `server.ts`. The token is in the path and masked in the logs (`loggablePath`).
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
    // One form field at most, small: the body is never read.
    express.urlencoded({ extended: false, limit: '1kb' }),
    asyncHandler(async (req, res) => {
      const params = mailStopParams.safeParse(req.params)
      await usecases.stopGuestMails({ stopToken: params.success ? params.data.stopToken : null })
      res.status(204).end()
    }),
  )

  return router
}
