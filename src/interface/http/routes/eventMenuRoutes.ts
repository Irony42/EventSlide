import { Router } from 'express'
import { asyncHandler } from '../middleware/asyncHandler'
import { requireCapability } from '../middleware/authz'
import { hostScopeOf } from '../middleware/scope'
import { toEventMenuResponseDto } from '../presenters/presenters'
import { sendJson, sendResult } from '../presenters/send'
import { eventMenuBody, eventSlugParams } from '../schemas/requestSchemas'
import type { HttpUseCases, RouteDeps } from '../useCases'

/**
 * The host's side of the event's menu (spec 52, ADR 0031): read it, write it whole.
 *
 * `requireCapability('manageEvent')`, the owner's and a co-organiser's (the use cases ask the same
 * right, so a moderator is `403 auth.forbidden` on either layer). A read answers `200` with the empty
 * menu when none was written: nothing is created by a GET. The page the **guests** open carries the
 * courses itself (`GET /api/i/:token`).
 */

export interface EventMenuRouteDeps extends Omit<RouteDeps, 'usecases'> {
  readonly usecases: Pick<HttpUseCases, 'getEventMenu' | 'saveEventMenu'>
}

export const eventMenuRoutes = ({ deps, usecases }: EventMenuRouteDeps): Router => {
  const router = Router()

  /** `GET /events/:eventSlug/menu`. */
  router.get(
    '/events/:eventSlug/menu',
    requireCapability('manageEvent', deps),
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)
      eventSlugParams.parse(req.params)

      const result = await usecases.getEventMenu({
        eventId: scope.event.id,
        actorId: scope.user.userId,
      })

      sendResult(res, result, (response, menu) => sendJson(response, toEventMenuResponseDto(menu)))
    }),
  )

  /** `PUT /events/:eventSlug/menu`: the whole menu; one with no course removes it. */
  router.put(
    '/events/:eventSlug/menu',
    requireCapability('manageEvent', deps),
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)
      eventSlugParams.parse(req.params)
      const body = eventMenuBody.parse(req.body)

      const result = await usecases.saveEventMenu({
        eventId: scope.event.id,
        actorId: scope.user.userId,
        menu: body,
      })

      sendResult(res, result, (response, menu) => sendJson(response, toEventMenuResponseDto(menu)))
    }),
  )

  return router
}
