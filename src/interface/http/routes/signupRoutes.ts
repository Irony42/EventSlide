import { Router, type RequestHandler } from 'express'
import { DomainError } from '../../../domain/shared/errors'
import { signupEnabled } from '../../../domain/signups/signupMode'
import { asyncHandler } from '../middleware/asyncHandler'
import { answerUndecodablePath } from '../middleware/errorHandler'
import { invitationLimiter, signupLimiter } from '../middleware/rateLimit'
import {
  toSignupAnswerDto,
  toSignupConfirmedDto,
  toSignupPreviewDto,
} from '../presenters/presenters'
import { sendError, sendJson, sendResult } from '../presenters/send'
import { startSession } from '../middleware/session'
import {
  invitationTokenParams,
  signupConfirmBody,
  signupRequestBody,
} from '../schemas/requestSchemas'
import type { HttpDeps } from '../types'
import type { HttpUseCases } from '../useCases'

/**
 * The visitor's side of self-service signup (spec 31, ADR 0018): the form, what a mailed link is, and
 * pressing "Confirm".
 *
 * **Genuinely public, and each route says so.** Nobody is signed in; the credential, where there is one,
 * is the link. What belongs on a route like this is a limiter per client address, the answer kept out of
 * every cache, and **the same answer** for everything that depends on what the box knows about an address.
 *
 * - **While `SIGNUP=off` every route is `404 feature.unavailable`**, before the body is read by any use
 *   case and before a limiter is spent. It depends on configuration alone.
 * - `POST /signup` is `202 {status}`: `sent` for a new address, a known one, one already waiting, one
 *   refused lately, one over its cap and a filled honeypot alike; `busy` only when the whole box has reached
 *   its confirmations for the day. Its limiter is per hour (`SIGNUP_RATE_LIMIT_PER_HOUR`), and the body is read
 *   up to 4 KB by `server.ts`, ahead of the global parser. The mail is sent behind `completion`, which the
 *   response does not wait for.
 * - `GET /signup/confirm/:token` spends nothing (a mail scanner opens links); `POST` confirms. Spec 37: the `GET`
 *   also says which `form` the page shows (a password and a name, or the button alone), and the `POST` takes an
 *   **optional** body with the name and the password. With them, in mode `open`, the account opens in that request and
 *   the answer is `signedIn` with a fresh session (the same one an accepted invitation gets); without, nothing changed. A link that is
 *   unknown, malformed, spent, revoked or expired is the same `404 signup.confirmationNotFound`.
 *
 * The token is in the path and the logged path replaces it with `:token` (`loggablePath`). CSRF is the
 * ordinary gate every public write meets (`requireCsrfToken`, ahead of this router).
 */

export interface SignupRouteDeps {
  readonly deps: HttpDeps
  readonly usecases: Pick<
    HttpUseCases,
    'requestSignup' | 'previewSignupConfirmation' | 'confirmSignup'
  >
}

export const signupRoutes = ({ deps, usecases }: SignupRouteDeps): Router => {
  const router = Router()

  // One limiter per route, built once: each has its own store, so looking at links does not spend the
  // allowance of the form. The form's is hourly; the links' are the sign-in budget, as an invitation's.
  const formLimiter = signupLimiter(deps.config.signup.rateLimitPerHour)
  const previewLimiter = invitationLimiter(deps.config.rateLimits.loginPerMinute)
  const confirmLimiter = invitationLimiter(deps.config.rateLimits.loginPerMinute)

  /** The refusal of a box with signup off: configuration, never the caller. */
  const unavailable: RequestHandler = (_req, res, next) => {
    if (signupEnabled(deps.config.signup.mode)) {
      next()
      return
    }
    res.setHeader('Cache-Control', 'no-store')
    sendError(res, DomainError.notFound('feature.unavailable'))
  }

  router.post(
    '/signup',
    // Genuinely public: a stranger asking for an account, and that is the whole point. The switch first,
    // then the limiter that belongs here.
    unavailable,
    formLimiter,
    asyncHandler(async (req, res) => {
      res.setHeader('Cache-Control', 'no-store')
      const body = signupRequestBody.parse(req.body)

      const result = await usecases.requestSignup({
        email: body.email,
        clientName: body.clientName,
        ...(body.note === undefined ? {} : { note: body.note }),
        ...(body.eventDate === undefined || body.eventDate === ''
          ? {}
          : { eventDate: body.eventDate }),
        locale: body.locale,
        website: body.website,
        ...(body.from === undefined ? {} : { origin: body.from }),
        ...(body.page === undefined ? {} : { sitePage: body.page }),
      })
      if (!result.ok) {
        sendError(res, result.error)
        return
      }
      // The mail is behind `completion`, deliberately not awaited: how long a relay takes to say yes would
      // tell an address that is mailed from one that is not.
      res.status(202).json(toSignupAnswerDto(result.value))
    }),
  )

  /** A request that is not a link at all is answered like a dead one. */
  const notFound = (): DomainError => DomainError.notFound('signup.confirmationNotFound')

  router.get(
    '/signup/confirm/:token',
    // Genuinely public: the link is the credential, and looking at it spends nothing.
    unavailable,
    previewLimiter,
    asyncHandler(async (req, res) => {
      res.setHeader('Cache-Control', 'no-store')
      const params = invitationTokenParams.safeParse(req.params)
      if (!params.success) {
        sendError(res, notFound())
        return
      }
      const result = await usecases.previewSignupConfirmation({ token: params.data.token })
      sendResult(res, result, (response, preview) =>
        sendJson(response, toSignupPreviewDto(preview)),
      )
    }),
  )

  router.post(
    '/signup/confirm/:token',
    // Genuinely public, for the same reason, and the one route that can open an account: the link spent
    // here is the proof of the mailbox. The body is optional (name and password, spec 37).
    unavailable,
    confirmLimiter,
    asyncHandler(async (req, res) => {
      res.setHeader('Cache-Control', 'no-store')
      const params = invitationTokenParams.safeParse(req.params)
      if (!params.success) {
        sendError(res, notFound())
        return
      }
      const body = signupConfirmBody.parse(req.body ?? {})
      const result = await usecases.confirmSignup({
        token: params.data.token,
        ...('password' in body
          ? { credentials: { displayName: body.displayName, password: body.password } }
          : {}),
        ...(body.acceptTerms === undefined ? {} : { termsAccepted: body.acceptTerms }),
      })
      if (!result.ok) {
        sendError(res, result.error)
        return
      }
      // The person has just chosen a password, which is a sign-in: the same fresh session and CSRF token a login
      // gets (`startSession` regenerates the session id, so none can be fixed beforehand). Nothing is started for
      // any other answer. A failure to start leaves the account made: the person signs in with their password.
      if (result.value.signedInAs !== undefined) {
        try {
          await startSession(req, res, deps, result.value.signedInAs)
        } catch (error) {
          // The account exists and the link is spent: a 500 here would leave the person with a dead link and no way
          // to know their account is open. Say so, and send them to sign in with the password they just chose.
          req.context.logger.error(
            'a signup account was opened but its session could not be started',
            {
              errorName: error instanceof Error ? error.name : 'unknown',
            },
          )
          sendJson(res, { next: 'signIn' })
          return
        }
      }
      // `next` and nothing else: never a link, never the address, never the invitation's token.
      sendJson(res, toSignupConfirmedDto(result.value))
    }),
  )

  // A path Express cannot decode (`/signup/confirm/%`) is a dead link, answered like every other.
  router.use(
    answerUndecodablePath((res) => {
      res.setHeader('Cache-Control', 'no-store')
      sendError(res, notFound())
    }),
  )

  return router
}
