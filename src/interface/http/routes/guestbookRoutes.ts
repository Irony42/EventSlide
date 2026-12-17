import { Router } from 'express'
import type { RequestHandler } from 'express'
import { asGuestbookEntryId } from '../../../domain/shared/ids'
import { requireGuest, requireCapability } from '../middleware/authz'
import {
  GUESTBOOK_WRITES_PER_GUEST_PER_MINUTE,
  guestWriteLimiter,
  guestbookGuestLimiter,
} from '../middleware/rateLimit'
import { withGuest, withModerator } from '../middleware/scope'
import {
  toCreatedGuestbookEntryDto,
  toGuestbookEntryDto,
  toGuestbookQueueItemDto,
} from '../presenters/presenters'
import { sendJson, sendResult, sendResultNoContent } from '../presenters/send'
import {
  guestbookBody,
  guestbookEntryParams,
  guestbookQueueQuery,
  moderationDecisionBody,
} from '../schemas/requestSchemas'
import type { GuestbookQueueDto, MyGuestbookDto } from '../presenters/dto'
import type { HttpDeps } from '../types'
import type { HttpUseCases } from '../useCases'

/**
 * The guest's side of the guestbook (spec 01): write a message, read one's own, take one back.
 *
 * Three routes, every one the guest's and every one behind `requireGuest`, which resolves the
 * device token to a guest and refuses a revoked one (a revoked guest keeps only "delete everything
 * I sent"). **Whose message it is comes from the token and never from the request**: the body
 * carries text and nothing else, and `:entryId` names a row that the use case then checks belongs
 * to that guest.
 *
 * ## Two limiters, in two stages
 *
 * The coarse one, `guestWriteLimiter`, is per address and event and sits **ahead** of
 * `requireGuest`, as it does for every other guest write, so a flood is dropped before it costs a
 * token check. It is the bucket `guestRoutes` and the notice route already share, built once by
 * `server.ts`. The fine one, `guestbookGuestLimiter`, is per **guest** and sits right after
 * `requireGuest`, and it exists because the ceiling of three messages does not bound the abuse:
 * writing then taking back in a loop never holds more than three rows but announces a
 * `guestbook.changed` every turn, which makes every projector in the room re-read the wall, up to
 * 300 times a minute from one address. Writing, taking back **and leaving a voice message**
 * (`guestbookVoiceRoutes`) spend **the same** budget: one instance, **built once by `server.ts`**
 * and handed to both routers, since a limiter built inside each would be two budgets under one
 * constant. Its value is a constant in code, not a setting.
 *
 * There is no `deferToHostSurface` on the `DELETE`: the host has no `DELETE` on this path, so
 * there is no ambiguity about who is calling.
 */

export interface GuestbookRouteDeps {
  readonly deps: HttpDeps
  readonly usecases: Pick<
    HttpUseCases,
    | 'createGuestbookEntry'
    | 'listMyGuestbookEntries'
    | 'deleteGuestbookEntry'
    | 'listGuestbookQueue'
    | 'moderateGuestbookEntry'
  >
  /**
   * The guest-write bucket, **shared with `guestRoutes`** and built once by `server.ts`
   * (HTTP-H-01). Optional only so a test can mount this router alone.
   */
  readonly guestWriteRateLimiter?: RequestHandler
  /**
   * The per-guest budget, **shared with `guestbookVoiceRoutes`** and built once by `server.ts`
   * (spec 25): a guest who writes, records and takes back is one guest. When absent, one is built
   * here from {@link GuestbookRouteDeps.writesPerGuestPerMinute}, which is what a test that mounts
   * this router alone gets, as it always did.
   */
  readonly guestbookGuestRateLimiter?: RequestHandler
  /** The per-guest budget a router built on its own uses, overridable so a test can reach it in a few requests. */
  readonly writesPerGuestPerMinute?: number
}

export const guestbookRoutes = ({
  deps,
  usecases,
  guestWriteRateLimiter = guestWriteLimiter(deps.config.rateLimits.guestWritePerMinute),
  writesPerGuestPerMinute = GUESTBOOK_WRITES_PER_GUEST_PER_MINUTE,
  guestbookGuestRateLimiter = guestbookGuestLimiter(writesPerGuestPerMinute),
}: GuestbookRouteDeps): Router => {
  const router = Router()

  /** One instance for the writes: a guest who writes and removes is one guest. */
  const guestWrites = guestbookGuestRateLimiter

  /**
   * `POST /events/:eventSlug/guestbook` - a message.
   *
   * `201` with the stored message, including when it was the same message sent a moment ago
   * (`duplicate: true`, no new row, no new signal): a double tap and a retry on bad Wi-Fi answer
   * what the first request did, which is the convention a duplicate photograph already has.
   */
  router.post(
    '/events/:eventSlug/guestbook',
    guestWriteRateLimiter,
    requireGuest(deps),
    guestWrites,
    withGuest(async ({ event, guest }, req, res) => {
      const body = guestbookBody.parse(req.body)

      const result = await usecases.createGuestbookEntry({
        eventId: event.id,
        guestId: guest.id,
        text: body.text,
      })

      sendResult(res, result, (response, created) => {
        response.setHeader('Cache-Control', 'no-store')
        sendJson(response, toCreatedGuestbookEntryDto(created.entry, created.duplicate), 201)
      })
    }),
  )

  /**
   * `GET /events/:eventSlug/guestbook/mine` - the guest's own messages, with the server's verdict
   * on whether each can be taken back and whether a new one would be taken.
   *
   * `mine`, like `photos/mine` beside it, so there is no route by which one guest reads
   * another's. Never cached: it is the view a guest reloads to see whether the host published.
   */
  router.get(
    '/events/:eventSlug/guestbook/mine',
    requireGuest(deps),
    withGuest(async ({ event, guest }, _req, res) => {
      const result = await usecases.listMyGuestbookEntries({
        eventId: event.id,
        guestId: guest.id,
      })

      sendResult(res, result, (response, mine) => {
        response.setHeader('Cache-Control', 'no-store')
        const dto: MyGuestbookDto = {
          items: mine.items.map((item) => toGuestbookEntryDto(item.entry, item.canDelete)),
          accepting: mine.accepting,
          onWall: mine.onWall,
          voiceAvailable: mine.voiceAvailable,
          voiceMaxSeconds: mine.voiceMaxSeconds,
        }
        sendJson(response, dto)
      })
    }),
  )

  /**
   * `DELETE /events/:eventSlug/guestbook/:entryId` - take one's own message back.
   *
   * The rule is the photograph's (`GuestbookEntry.deletionVerdict`); the answers are
   * `404 guestbook.notFound` (also for somebody else's message), `403
   * event.guestSelfDeleteDisabled` and `403 guestbook.deleteForbidden`, and `204` on success.
   */
  router.delete(
    '/events/:eventSlug/guestbook/:entryId',
    guestWriteRateLimiter,
    requireGuest(deps),
    guestWrites,
    withGuest(async ({ event, guest }, req, res) => {
      const params = guestbookEntryParams.parse(req.params)

      const result = await usecases.deleteGuestbookEntry({
        eventId: event.id,
        entryId: asGuestbookEntryId(params.entryId),
        guestId: guest.id,
      })

      sendResultNoContent(res, result)
    }),
  )

  /**
   * `GET /events/:eventSlug/guestbook?status=&limit=` - the host's reading: what needs a decision
   * first, then the rest, with the author's first name. A moderator's, never a guest's (`403`).
   * No cursor: a book holds 500 messages at the most, and the domain orders the whole set before
   * the limit applies so the oldest pending one can never fall off the page.
   */
  router.get(
    '/events/:eventSlug/guestbook',
    requireCapability('moderate', deps),
    withModerator(async ({ eventId, actor }, req, res) => {
      const query = guestbookQueueQuery.parse(req.query)

      const result = await usecases.listGuestbookQueue({
        eventId,
        status: query.status ?? null,
        limit: query.limit,
        actor,
      })

      sendResult(res, result, (response, view) => {
        response.setHeader('Cache-Control', 'no-store')
        const dto: GuestbookQueueDto = {
          items: view.items.map((row) => toGuestbookQueueItemDto(row.entry, row.authorName)),
          pendingCount: view.pendingCount,
          voiceProcessing: view.voice.processing,
          voiceSealed: view.voice.sealed,
          voiceOpensAtMs: view.voice.opensAtMs,
          serverNowMs: view.voice.nowMs,
        }
        sendJson(response, dto)
      })
    }),
  )

  /**
   * `PATCH /events/:eventSlug/guestbook/:entryId/status` - one decision, in the photograph's
   * vocabulary (`publish`, `hide`, `reject`). `204`, like `PATCH photos/:id/status`.
   */
  router.patch(
    '/events/:eventSlug/guestbook/:entryId/status',
    requireCapability('moderate', deps),
    withModerator(async ({ eventId, actor }, req, res) => {
      const params = guestbookEntryParams.parse(req.params)
      const body = moderationDecisionBody.parse(req.body)

      const result = await usecases.moderateGuestbookEntry({
        eventId,
        entryId: asGuestbookEntryId(params.entryId),
        decision: body.decision,
        actor,
      })

      sendResultNoContent(res, result)
    }),
  )

  return router
}
