import { Router } from 'express'
import { asPhotoId } from '../../../domain/shared/ids'
import { asyncHandler } from '../middleware/asyncHandler'
import { requireCapability } from '../middleware/authz'
import {
  WALL_REMOTE_WRITES_PER_ACCOUNT_PER_MINUTE,
  wallRemoteWriteLimiter,
} from '../middleware/rateLimit'
import { hostScopeOf } from '../middleware/scope'
import { toWallRemoteResponseDto } from '../presenters/presenters'
import { sendJson, sendResult } from '../presenters/send'
import { eventSlugParams, wallRemoteFeaturedBody } from '../schemas/requestSchemas'
import type { HttpUseCases, RouteDeps } from '../useCases'

/**
 * The wall remote control (spec 40, ADR 0023): a moderator's pause, featured photograph and hidden QR
 * card, which every projector of the event obeys.
 *
 * ```
 * GET    /events/:slug/wall-remote            the state
 * PUT    /events/:slug/wall-remote/pause      pause every wall (idempotent)
 * DELETE /events/:slug/wall-remote/pause      resume
 * PUT    /events/:slug/wall-remote/featured   { photoId, seconds }: put one photograph on every wall
 * DELETE /events/:slug/wall-remote/featured   take it off
 * PUT    /events/:slug/wall-remote/qr         hide the QR card for ten minutes (idempotent)
 * DELETE /events/:slug/wall-remote/qr         show it again
 * PUT    /events/:slug/wall-remote/moment     launch the ambiance's moment (no body; idempotent while it plays)
 * DELETE /events/:slug/wall-remote/moment     cut it short
 * ```
 *
 * **A moderator's, not the owner's**, like the announcements: the person at the evening with a phone is
 * usually the moderator. A guest's token never reaches these routes (`requireCapability` reads a session).
 * Every one answers the state as the remote is shown it, and refuses an event that is not `live`
 * (`409 wallRemote.eventNotOpen`). The writes are behind an account-keyed limiter (a constant: the
 * feature adds no environment variable) and, like every host write, the CSRF gate.
 */

export interface WallRemoteRouteDeps extends Omit<RouteDeps, 'usecases'> {
  readonly usecases: Pick<
    HttpUseCases,
    | 'getWallRemote'
    | 'pauseWall'
    | 'resumeWall'
    | 'featurePhoto'
    | 'unfeaturePhoto'
    | 'hideQr'
    | 'showQr'
    | 'launchHostMoment'
    | 'endHostMoment'
  >
}

export const wallRemoteRoutes = ({ deps, usecases }: WallRemoteRouteDeps): Router => {
  const router = Router()
  const writeLimiter = wallRemoteWriteLimiter(WALL_REMOTE_WRITES_PER_ACCOUNT_PER_MINUTE)
  // Every route below carries its address as a literal: `requestContract.test.ts` reads them from the source.
  router.get(
    '/events/:eventSlug/wall-remote',
    requireCapability('moderate', deps),
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)
      eventSlugParams.parse(req.params)

      const result = await usecases.getWallRemote({
        eventId: scope.event.id,
        actorId: scope.user.userId,
      })

      sendResult(res, result, (response, reading) =>
        sendJson(response, toWallRemoteResponseDto(reading)),
      )
    }),
  )

  /** One route per verb and order, all the same shape: authorize, run the command, answer the state. */
  const order = (
    command:
      | 'pauseWall'
      | 'resumeWall'
      | 'unfeaturePhoto'
      | 'hideQr'
      | 'showQr'
      | 'launchHostMoment'
      | 'endHostMoment',
  ) =>
    [
      requireCapability('moderate', deps),
      writeLimiter,
      asyncHandler(async (req, res) => {
        const scope = hostScopeOf(req)
        eventSlugParams.parse(req.params)

        const result = await usecases[command]({
          eventId: scope.event.id,
          actorId: scope.user.userId,
        })

        sendResult(res, result, (response, reading) =>
          sendJson(response, toWallRemoteResponseDto(reading)),
        )
      }),
    ] as const

  router.put('/events/:eventSlug/wall-remote/pause', ...order('pauseWall'))
  router.delete('/events/:eventSlug/wall-remote/pause', ...order('resumeWall'))
  router.delete('/events/:eventSlug/wall-remote/featured', ...order('unfeaturePhoto'))
  router.put('/events/:eventSlug/wall-remote/qr', ...order('hideQr'))
  router.delete('/events/:eventSlug/wall-remote/qr', ...order('showQr'))
  router.put('/events/:eventSlug/wall-remote/moment', ...order('launchHostMoment'))
  router.delete('/events/:eventSlug/wall-remote/moment', ...order('endHostMoment'))

  router.put(
    '/events/:eventSlug/wall-remote/featured',
    requireCapability('moderate', deps),
    writeLimiter,
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)
      eventSlugParams.parse(req.params)
      const body = wallRemoteFeaturedBody.parse(req.body)

      const result = await usecases.featurePhoto({
        eventId: scope.event.id,
        actorId: scope.user.userId,
        photoId: asPhotoId(body.photoId),
        seconds: body.seconds,
      })

      sendResult(res, result, (response, reading) =>
        sendJson(response, toWallRemoteResponseDto(reading)),
      )
    }),
  )

  return router
}
