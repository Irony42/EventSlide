import { type RequestHandler, Router } from 'express'
import { DomainError } from '../../../domain/shared/errors'
import { asyncHandler } from '../middleware/asyncHandler'
import { requireUser } from '../middleware/authz'
import { userOf } from '../middleware/scope'
import type { FeedbackAskDecision, FeedbackPatch, MyFeedbackDto } from '../presenters/dto'
import { toMyFeedbackDto, toMyFeedbackStateDto } from '../presenters/feedbackPresenter'
import { sendError, sendJson, sendResult, sendResultNoContent } from '../presenters/send'
import {
  feedbackAskBody,
  feedbackPatchBody,
  feedbackSubmissionBody,
} from '../schemas/requestSchemas'
import type { HttpUseCases, RouteDeps } from '../useCases'

/**
 * The hosts' feedback (spec 43, ADR 0025), `/api/me/feedback`, for **the signed-in account only**: nothing here takes
 * an account id from a request, and the evening asked about is the one the server chooses.
 *
 * - `GET`: `{ enabled, site, ask, feedback }`. With `HOST_FEEDBACK=off` it answers `{ enabled: false, ... null }`, so a
 *   page can ask without knowing the setting.
 * - `POST`: gives the feedback, `201`. `409 feedback.alreadyGiven`, `404 feedback.notAsked` for an evening that is not
 *   the one asked about now (another account's too), `400 feedback.*` for the rest.
 * - `PUT /ask`: `later` or `never`, `204`.
 * - `PATCH`: `{ publish: false }`, takes the publication back, `200`.
 * - `DELETE`: erases the feedback, `204`.
 *
 * The ask and a new feedback (`POST`, `PUT /ask`) answer `404 feature.unavailable` when `HOST_FEEDBACK` is off; reading, taking back and deleting a feedback already given do not. CSRF-gated like every
 * write, `no-store` on every answer.
 */

export interface FeedbackRouteDeps extends Omit<RouteDeps, 'usecases'> {
  readonly usecases: Pick<
    HttpUseCases,
    | 'getMyFeedback'
    | 'submitFeedback'
    | 'decideFeedbackAsk'
    | 'withdrawFeedbackPublication'
    | 'deleteMyFeedback'
  >
}

export const feedbackRoutes = ({ deps, usecases }: FeedbackRouteDeps): Router => {
  const router = Router()

  /** The refusal of a box with the feedback off: configuration, never the caller. */
  const available: RequestHandler = (_req, res, next) => {
    if (deps.config.hostFeedback) {
      next()
      return
    }
    res.setHeader('Cache-Control', 'no-store')
    sendError(res, DomainError.notFound('feature.unavailable'))
  }

  router.get(
    '/me/feedback',
    requireUser(deps),
    asyncHandler(async (req, res) => {
      const state = await usecases.getMyFeedback({ userId: userOf(req).userId })

      res.setHeader('Cache-Control', 'no-store')
      sendJson(res, toMyFeedbackStateDto(state))
    }),
  )

  router.post(
    '/me/feedback',
    requireUser(deps),
    available,
    asyncHandler(async (req, res) => {
      const body = feedbackSubmissionBody.parse(req.body)

      const result = await usecases.submitFeedback({ userId: userOf(req).userId, ...body })

      res.setHeader('Cache-Control', 'no-store')
      sendResult(res, result, (response, feedback) =>
        sendJson<MyFeedbackDto>(response, toMyFeedbackDto(feedback), 201),
      )
    }),
  )

  router.put(
    '/me/feedback/ask',
    requireUser(deps),
    available,
    asyncHandler(async (req, res) => {
      const body: FeedbackAskDecision = feedbackAskBody.parse(req.body)

      const result = await usecases.decideFeedbackAsk({
        userId: userOf(req).userId,
        eventSlug: body.eventSlug,
        choice: body.choice,
      })

      res.setHeader('Cache-Control', 'no-store')
      sendResultNoContent(res, result)
    }),
  )

  // Taking back the leave to publish, and deleting, stay open on a box that turned the asking off: a feedback already
  // given may be on the site, and its author's consent cannot hang on a setting.
  router.patch(
    '/me/feedback',
    requireUser(deps),
    asyncHandler(async (req, res) => {
      const patch: FeedbackPatch = feedbackPatchBody.parse(req.body)
      void patch

      const result = await usecases.withdrawFeedbackPublication({ userId: userOf(req).userId })

      res.setHeader('Cache-Control', 'no-store')
      sendResult(res, result, (response, feedback) =>
        sendJson<MyFeedbackDto>(response, toMyFeedbackDto(feedback)),
      )
    }),
  )

  router.delete(
    '/me/feedback',
    requireUser(deps),
    asyncHandler(async (req, res) => {
      const result = await usecases.deleteMyFeedback({ userId: userOf(req).userId })

      res.setHeader('Cache-Control', 'no-store')
      sendResultNoContent(res, result)
    }),
  )

  return router
}
