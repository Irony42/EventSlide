import { Router } from 'express'
import { asyncHandler } from '../middleware/asyncHandler'
import { requireCapability } from '../middleware/authz'
import { toShareLinkCreatedDto, toShareLinkDto } from '../presenters/presenters'
import type {
  AlbumMailRoundDto,
  AlbumMailRoundResponseDto,
  ShareLinkResponseDto,
} from '../presenters/dto'
import { sendJson, sendResult, sendResultNoContent } from '../presenters/send'
import { shareLinkBody } from '../schemas/requestSchemas'
import { hostScopeOf } from '../middleware/scope'
import type { HttpUseCases, RouteDeps } from '../useCases'

/**
 * The host's side of the shared gallery (roadmap §4.1): view, make and revoke the one
 * link an event has.
 *
 * **Owner only, on all three.** Publishing the album beyond the room is a decision about
 * the whole event, the same grant as its settings; and the view is owner-only as well, so
 * a moderator is never shown a panel whose every button would come back 403. A stranger
 * gets the 404 `requireCapability` gives every non-member, never a 403 that would confirm the
 * event exists.
 *
 * **`Cache-Control: no-store` on both reads.** The create response carries the address —
 * the only time it exists anywhere but in the host's own message — and neither it nor the
 * link's status should be kept by anything between the host and this box.
 */

export interface ShareLinkRouteDeps extends Omit<RouteDeps, 'usecases'> {
  readonly usecases: Pick<
    HttpUseCases,
    'getShareLink' | 'getGuestAlbumMails' | 'createShareLink' | 'revokeShareLink'
  >
}

export const shareLinkRoutes = ({ deps, usecases, presenter }: ShareLinkRouteDeps): Router => {
  const router = Router()

  router.get(
    '/events/:eventSlug/share-link',
    requireCapability('manageEvent', deps),
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)

      const result = await usecases.getShareLink({
        eventId: scope.event.id,
        actorId: scope.user.userId,
      })

      // The mail of the link to the guests (spec 45, G7): numbers only, read beside the link and only once the link was
      // read (same guard); a courtesy, so that when it cannot be read the link is still answered, with nobody to mail.
      const mail = result.ok
        ? await usecases.getGuestAlbumMails({
            eventId: scope.event.id,
            actorId: scope.user.userId,
            withAudience: true,
          })
        : null
      sendResult(res, result, (response, view) => {
        const dto: ShareLinkResponseDto = {
          link: view === null ? null : toShareLinkDto(view),
          guestMail: mail !== null && mail.ok ? mail.value : { audience: 0, round: null },
        }
        response.setHeader('Cache-Control', 'no-store')
        sendJson(response, dto)
      })
    }),
  )

  // What a page polls while the mails of a new link leave: the round alone, no audience worked out.
  router.get(
    '/events/:eventSlug/share-link/mail',
    requireCapability('manageEvent', deps),
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)

      const result = await usecases.getGuestAlbumMails({
        eventId: scope.event.id,
        actorId: scope.user.userId,
        withAudience: false,
      })

      sendResult(res, result, (response, forecast) => {
        const round: AlbumMailRoundDto | null = forecast.round
        const dto: AlbumMailRoundResponseDto = { round }
        response.setHeader('Cache-Control', 'no-store')
        sendJson(response, dto)
      })
    }),
  )

  router.post(
    '/events/:eventSlug/share-link',
    requireCapability('manageEvent', deps),
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)
      const body = shareLinkBody.parse(req.body)

      const result = await usecases.createShareLink({
        eventId: scope.event.id,
        actorId: scope.user.userId,
        lifetimeDays: body.expiresInDays ?? null,
        password: body.password ?? null,
        mailGuests: body.mailGuests ?? false,
      })

      sendResult(res, result, (response, created) => {
        response.setHeader('Cache-Control', 'no-store')
        sendJson(response, toShareLinkCreatedDto(created, presenter), 201)
      })
    }),
  )

  router.delete(
    '/events/:eventSlug/share-link',
    requireCapability('manageEvent', deps),
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)

      const result = await usecases.revokeShareLink({
        eventId: scope.event.id,
        actorId: scope.user.userId,
      })

      sendResultNoContent(res, result)
    }),
  )

  return router
}
