import { Router } from 'express'
import { asyncHandler } from '../middleware/asyncHandler'
import { requireCapability } from '../middleware/authz'
import {
  PREPARATION_WRITES_PER_ACCOUNT_PER_MINUTE,
  preparationWriteLimiter,
  testSessionLimiter,
} from '../middleware/rateLimit'
import { hostScopeOf } from '../middleware/scope'
import { TEST_SESSIONS_PER_HOUR } from '../../../domain/preparation/testSession'
import { toPreparationDto, toTestSessionDto } from '../presenters/presenters'
import { sendJson, sendNoContent, sendResult } from '../presenters/send'
import {
  eventSlugParams,
  preparationAckBody,
  preparationAckKeyParams,
} from '../schemas/requestSchemas'
import type { HttpUseCases, RouteDeps } from '../useCases'

/**
 * The host's preparation checklist (spec 38, ADR 0022): what the server has seen of an evening
 * being got ready, line by line.
 *
 * **The owner's.** `requireCapability('moderate')` resolves the event and the caller's place in it (a
 * stranger is the usual `404`); the use case then answers `404 event.notFound` to a moderator too,
 * because a moderator does not prepare the evening. A guest's token never reaches these routes (a
 * session is read), so nobody who opens the wall's URL can tick a line.
 *
 * Three writes, so the CSRF gate and the no-store default apply as to every host route, plus an
 * account-keyed write limiter (a constant: the feature adds no environment variable). The checklist
 * never disturbs and sends nothing: these routes only read and record.
 */

export interface PreparationRouteDeps extends Omit<RouteDeps, 'usecases'> {
  readonly usecases: Pick<
    HttpUseCases,
    | 'getPreparation'
    | 'acknowledgePreparation'
    | 'retractPreparation'
    | 'setPreparationDismissed'
    | 'startTestSession'
    | 'endTestSession'
  >
}

export const preparationRoutes = ({ deps, usecases, presenter }: PreparationRouteDeps): Router => {
  const router = Router()
  const writeLimiter = preparationWriteLimiter(PREPARATION_WRITES_PER_ACCOUNT_PER_MINUTE)
  const startLimiter = testSessionLimiter(TEST_SESSIONS_PER_HOUR)

  /** `GET /events/:eventSlug/preparation`: the lines, the count, and whether the card is folded. */
  router.get(
    '/events/:eventSlug/preparation',
    requireCapability('moderate', deps),
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)
      eventSlugParams.parse(req.params)

      const result = await usecases.getPreparation({
        eventId: scope.event.id,
        actorId: scope.user.userId,
      })

      sendResult(res, result, (response, view) => sendJson(response, toPreparationDto(view)))
    }),
  )

  /** `POST /events/:eventSlug/preparation/ack`: "Garder celle-ci", "Garder ce réglage", the kit printed. */
  router.post(
    '/events/:eventSlug/preparation/ack',
    requireCapability('moderate', deps),
    writeLimiter,
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)
      eventSlugParams.parse(req.params)
      const body = preparationAckBody.parse(req.body)

      const result = await usecases.acknowledgePreparation({
        eventId: scope.event.id,
        actorId: scope.user.userId,
        key: body.key,
      })

      sendResult(res, result, (response, acknowledged) =>
        sendJson(response, { key: acknowledged.key }),
      )
    }),
  )

  /** `DELETE /events/:eventSlug/preparation/ack/:key`: takes an agreement back ("Pas d'invitation" only). Idempotent. */
  router.delete(
    '/events/:eventSlug/preparation/ack/:key',
    requireCapability('moderate', deps),
    writeLimiter,
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)
      const params = preparationAckKeyParams.parse(req.params)

      const result = await usecases.retractPreparation({
        eventId: scope.event.id,
        actorId: scope.user.userId,
        key: params.key,
      })

      sendResult(res, result, (response) => sendNoContent(response))
    }),
  )

  /** `PUT /events/:eventSlug/preparation/dismiss`: "Masquer la liste". Idempotent. */
  router.put(
    '/events/:eventSlug/preparation/dismiss',
    requireCapability('moderate', deps),
    writeLimiter,
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)
      eventSlugParams.parse(req.params)

      const result = await usecases.setPreparationDismissed({
        eventId: scope.event.id,
        actorId: scope.user.userId,
        dismissed: true,
      })

      sendResult(res, result, (response) => sendNoContent(response))
    }),
  )

  /** `DELETE /events/:eventSlug/preparation/dismiss`: "Rouvrir la préparation". Idempotent. */
  router.delete(
    '/events/:eventSlug/preparation/dismiss',
    requireCapability('moderate', deps),
    writeLimiter,
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)
      eventSlugParams.parse(req.params)

      const result = await usecases.setPreparationDismissed({
        eventId: scope.event.id,
        actorId: scope.user.userId,
        dismissed: false,
      })

      sendResult(res, result, (response) => sendNoContent(response))
    }),
  )

  /**
   * `POST /events/:eventSlug/preparation/test`: "Tester mon événement". Erases the previous rehearsal, mints
   * a key (only its digest is kept) and answers the link **once**: `{ link, token, expiresAt }`. A draft
   * or a live event (`409 preparation.testNotAllowed` otherwise); five an hour per event.
   */
  router.post(
    '/events/:eventSlug/preparation/test',
    requireCapability('moderate', deps),
    startLimiter,
    writeLimiter,
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)
      eventSlugParams.parse(req.params)

      const result = await usecases.startTestSession({
        eventId: scope.event.id,
        actorId: scope.user.userId,
      })

      sendResult(res, result, (response, started) =>
        sendJson(response, toTestSessionDto(started, presenter), 201),
      )
    }),
  )

  /** `DELETE /events/:eventSlug/preparation/test`: erases the rehearsal now. `204`, idempotent. */
  router.delete(
    '/events/:eventSlug/preparation/test',
    requireCapability('moderate', deps),
    writeLimiter,
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)
      eventSlugParams.parse(req.params)

      const result = await usecases.endTestSession({
        eventId: scope.event.id,
        actorId: scope.user.userId,
      })

      sendResult(res, result, (response) => sendNoContent(response))
    }),
  )

  return router
}
