import { Router, type RequestHandler, type Response } from 'express'
import multer from 'multer'
import type { Event } from '../../../domain/events/event'
import { can, type EventRole } from '../../../domain/events/eventRole'
import { DomainError } from '../../../domain/shared/errors'
import type { UserId } from '../../../domain/shared/ids'
import { asAccountTokenId, asClientId, asGuestId, asUserId } from '../../../domain/shared/ids'
import type { Result } from '../../../domain/shared/result'
import { multipartBody } from '../middleware/multipartBody'
import { asyncHandler } from '../middleware/asyncHandler'
import { createDiskSpaceGuard } from '../middleware/diskSpaceGuard'
import { requireCapability, requireUser } from '../middleware/authz'
import { hostScopeOf, userOf } from '../middleware/scope'
import {
  invitationIssueLimiter,
  logoLimiter,
  uploadBodyDeadline,
  uploadConcurrencyLimiter,
  venuePhotoLimiter,
} from '../middleware/rateLimit'
import {
  toEventDto,
  toEventDateNoticeDto,
  toEventSummaryDto,
  toEventStatsDto,
  toGuestDto,
  toModeratorDto,
  toModeratorInvitationDto,
  toInvitationIssuedDto,
} from '../presenters/presenters'
import type { EventStatsResponseDto, GuestListResponseDto } from '../presenters/dto'
import { sendError, sendJson, sendResult, sendResultNoContent } from '../presenters/send'
import {
  createEventBody,
  duplicateEventBody,
  eventDateBody,
  eventDateNoticeQuery,
  eventScheduleBody,
  eventSlugParams,
  eventStatusBody,
  eventStatsQuery,
  guestListQuery,
  guestParams,
  changeMemberRoleBody,
  moderatorInvitationBody,
  moderatorInvitationParams,
  moderatorParams,
  renameEventBody,
  updateSettingsBody,
} from '../schemas/requestSchemas'
import type { RouteDeps } from '../useCases'

/**
 * `RouteDeps` plus the one piece of this surface that is not a use case: the limiter
 * guarding `POST /events`. Built once in `server.ts`, exactly as `uploadRateLimiter` is
 * — `express-rate-limit` mints a fresh `MemoryStore` per call, so constructing it here
 * instead would give every test (and, in `server.ts`, every request) its own store
 * wearing one configuration key.
 */
export interface EventRouteDeps extends RouteDeps {
  readonly creationLimiter: RequestHandler
  /**
   * The slots of the two brand uploads (venue photograph, logo). Built here when absent, which
   * is already one pool for both routes, the one router that owns them; a test passes its own.
   */
  readonly brandUploadConcurrencyLimiter?: RequestHandler
  /** The deadline for such a body to arrive (L4). Built from `deps` when absent. */
  readonly bodyDeadline?: RequestHandler
}

/**
 * The host's brand uploads get a **pool of their own**, separate from the guests'
 * (`server.ts`'s `sharedUploadConcurrencyLimiter`): sharing it would let an owner's slow PUTs spend
 * what guests need on a wedding night. What bounds this pool is heap: each slot is at most
 * `MAX_UPLOAD_BYTES` of buffer, so the worst case is 4 x that (100 MB by default). Four box-wide
 * because a hosted box has many owners, and two per event because the settings page lets a host
 * start the logo and the venue photograph at once: one slot per event would answer that one host
 * a misleading `429 upload.busy`. Not configurable: no operator has a reason to trade guests'
 * room for hosts' (a new variable would need its own docs row for no use).
 */
const BRAND_UPLOAD_SLOTS = { max: 4, perEvent: 2 } as const

/**
 * The host's surface: the dashboard, one event, its settings and lifecycle, its guests
 * and its moderators.
 *
 * Every route carries an explicit decision from `middleware/authz`. `requireUser` for
 * the two that are not event-scoped; `requireCapability(…, deps)` for the rest, which means
 * "of **this** event" and never "is logged in" — 1.0 had one `isAuthenticated` check
 * and a `partyId` column, so every authenticated user was implicitly authorized for
 * their one party.
 *
 * Two consequences of docs/API.md that show up in every handler here:
 *
 * - A caller with a session but no part in the event gets **404**, not 403. A 403
 *   would confirm the event exists and turn this surface into an enumeration oracle
 *   for other people's weddings. `requireCapability` makes that choice, and so does every
 *   use case below, so it holds even if one of them is ever called from elsewhere.
 * - The slug is parsed and resolved by `requireCapability` before a handler runs, so
 *   handlers read the resolved `Event` off the request context instead of re-reading
 *   the raw parameter. `req.params` is parsed where something else is read out of it —
 *   a guest id, a user id — and `req.body` and `req.query` always.
 */
export const eventRoutes = ({
  deps,
  usecases,
  presenter,
  creationLimiter,
  brandUploadConcurrencyLimiter: brandConcurrencyLimiter = uploadConcurrencyLimiter(
    BRAND_UPLOAD_SLOTS,
  ),
  bodyDeadline = uploadBodyDeadline(deps.config.uploads.bodyTimeoutMs),
}: EventRouteDeps): Router => {
  const router = Router()

  /**
   * Answers with one event. Every route that returns an `EventDto` ends here, so the
   * join code, the join URL and the counts cannot differ between them.
   *
   * What the event holds (its counts) and the limits it is under (the quota the box will
   * actually hold it to, its live window) are one use case, `getEventView`, whatever the
   * route's own use case was.
   */
  const sendEvent = async (
    res: Response,
    result: Result<Event, DomainError>,
    actor: { readonly role: EventRole; readonly userId: UserId },
    status = 200,
  ): Promise<void> => {
    if (!result.ok) {
      sendError(res, result.error)
      return
    }
    const { event, counts, limits, purge, now, readyCount } = await usecases.getEventView({
      event: result.value,
    })
    // The badge of the replies page: the host's own (owner or co-host), read per account; a moderator is
    // not told. One extra count per host answer on purpose: the figure is per member (`rsvp_seen_at`), so it cannot
    // ride the shared event view.
    const unseenRsvps = can(actor.role, 'manageEvent')
      ? await usecases.countUnseenRsvps({ eventId: event.id, actorId: actor.userId })
      : undefined
    sendJson(
      res,
      toEventDto(
        {
          event,
          role: actor.role,
          counts,
          limits,
          purge,
          now,
          readyCount,
          ...(unseenRsvps === undefined ? {} : { unseenRsvps }),
        },
        presenter,
      ),
      status,
    )
  }

  // ---------------------------------------------------------------- dashboard --

  router.get(
    '/events',
    requireUser(deps),
    asyncHandler(async (req, res) => {
      const user = userOf(req)

      const result = await usecases.listEventsForHost({ userId: user.userId })

      // An empty dashboard is a 200 with an empty list. A 404 would make "no events
      // yet" look like a broken page on a host's first login.
      return sendResult(res, result, (response, summaries) =>
        sendJson(response, { items: summaries.map((summary) => toEventSummaryDto(summary)) }),
      )
    }),
  )

  router.post(
    '/events',
    requireUser(deps),
    // After `requireUser`, which is what puts an account on the request for this
    // limiter to key on (P4-09 / D-14: 20 creations per account per hour, by default).
    creationLimiter,
    asyncHandler(async (req, res) => {
      const user = userOf(req)
      const body = createEventBody.parse(req.body)

      const result = await usecases.createEvent({
        ownerId: user.userId,
        name: body.name,
        // Spread conditionally rather than passed as `undefined`:
        // `exactOptionalPropertyTypes` is on, and **absent** is the value that carries
        // meaning here — it is what tells `createEvent` to derive the slug from the
        // name with the same function the create form previews with, and to apply the
        // configured default quota.
        ...(body.slug === undefined ? {} : { slug: body.slug }),
        ...(body.startsAt === undefined
          ? {}
          : { startsAt: body.startsAt === null ? null : new Date(body.startsAt) }),
        ...(body.startTimeKnown === undefined ? {} : { startTimeKnown: body.startTimeKnown }),
        ...(body.timeZone === undefined ? {} : { timeZone: body.timeZone }),
        ...(body.quotaBytes === undefined || body.quotaBytes === null
          ? {}
          : { quotaBytes: body.quotaBytes }),
        // Same conditional spread and the same reason: absent means "the product
        // defaults", which is a different thing from any template name.
        ...(body.template === undefined ? {} : { template: body.template }),
        // The in-season ambiance the host picked on the form, applied over the template's own.
        ...(body.ambiance === undefined ? {} : { ambiance: body.ambiance }),
        // The creator's own language, read once in their browser and stored on the
        // event. Absent means the product default, which is a different thing from any
        // tag — and it is what an event created through the API gets.
        ...(body.wallLanguage === undefined ? {} : { wallLanguage: body.wallLanguage }),
        // Which client the event is for, when the caller says. Absent is the common case
        // and carries meaning: the use case attaches a member of one client to it, and
        // refuses a member of several who did not choose.
        ...(body.clientId === undefined ? {} : { clientId: asClientId(body.clientId) }),
      })

      // The creator is the owner: `createEvent` grants that membership as part of
      // creating the event — the `owner_id` column alone would not do, since every
      // authorization decision reads `roleFor` — so there is no role to look up.
      await sendEvent(res, result, { role: 'owner', userId: user.userId }, 201)
    }),
  )

  // ---------------------------------------------------------------- one event --

  /**
   * "Repartir d'une de vos soirées": a draft copy of this event's configuration, owned by the
   * caller. `requireCapability('duplicateEvent')` answers a stranger 404 and a moderator 403 before anything runs,
   * and the use case asks again. The limiter is the creation one: a duplicate is a creation.
   */
  router.post(
    '/events/:eventSlug/duplicate',
    requireCapability('duplicateEvent', deps),
    creationLimiter,
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)
      const body = duplicateEventBody.parse(req.body)

      const result = await usecases.duplicateEvent({
        sourceId: scope.event.id,
        actorId: scope.user.userId,
        name: body.name,
        ...(body.slug === undefined ? {} : { slug: body.slug }),
        ...(body.startsAt === undefined
          ? {}
          : { startsAt: body.startsAt === null ? null : new Date(body.startsAt) }),
        ...(body.startTimeKnown === undefined ? {} : { startTimeKnown: body.startTimeKnown }),
        ...(body.timeZone === undefined ? {} : { timeZone: body.timeZone }),
      })

      // The caller owns the copy: `createEvent` granted that membership.
      await sendEvent(res, result, { role: 'owner', userId: scope.user.userId }, 201)
    }),
  )

  router.get(
    '/events/:eventSlug',
    requireCapability('moderate', deps),
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)
      const params = eventSlugParams.parse(req.params)

      const result = await usecases.getEventBySlug({ slug: params.eventSlug })

      await sendEvent(res, result, { role: scope.role, userId: scope.user.userId })
    }),
  )

  router.patch(
    '/events/:eventSlug',
    requireCapability('manageEvent', deps),
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)
      const body = renameEventBody.parse(req.body)

      const result = await usecases.renameEvent({
        eventId: scope.event.id,
        actorId: scope.user.userId,
        name: body.name,
      })

      await sendEvent(res, result, { role: scope.role, userId: scope.user.userId })
    }),
  )

  /**
   * The evening's one date (spec 54): the wall, the invitation and the mails read it. The host's and the
   * co-host's, like the settings.
   */
  router.patch(
    '/events/:eventSlug/date',
    requireCapability('manageEvent', deps),
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)
      const body = eventDateBody.parse(req.body)

      const result = await usecases.setEventDate({
        eventId: scope.event.id,
        actorId: scope.user.userId,
        ...body,
      })

      await sendEvent(res, result, { role: scope.role, userId: scope.user.userId })
    }),
  )

  /** What saving this date would mail: a number, from when, and at 0 why. Never an address. */
  router.get(
    '/events/:eventSlug/date/notice',
    requireCapability('manageEvent', deps),
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)
      const query = eventDateNoticeQuery.parse(req.query)

      const result = await usecases.getEventDateNotice({
        eventId: scope.event.id,
        actorId: scope.user.userId,
        startsAt: query.startsAt ?? null,
        startTimeKnown: query.startTimeKnown === 'true',
        timeZone: query.timeZone ?? null,
      })

      sendResult(res, result, (response, notice) => {
        response.setHeader('Cache-Control', 'no-store')
        sendJson(response, toEventDateNoticeDto(notice))
      })
    }),
  )

  router.patch(
    '/events/:eventSlug/settings',
    requireCapability('manageEvent', deps),
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)
      const body = updateSettingsBody.parse(req.body)

      const result = await usecases.updateEventSettings({
        eventId: scope.event.id,
        actorId: scope.user.userId,
        // Forwarded field by field, and nothing is defaulted. An absent field means
        // "leave it alone" and `null` means "no limit" — two different intents from
        // the same form. Filling in a default here would turn "do not touch
        // retention" into "keep forever", and `retentionDays: undefined` would hand
        // the domain a value it has to guess at.
        patch: {
          ...(body.moderation === undefined ? {} : { moderation: body.moderation }),
          ...(body.allowCaptions === undefined ? {} : { allowCaptions: body.allowCaptions }),
          ...(body.allowReactions === undefined ? {} : { allowReactions: body.allowReactions }),
          ...(body.allowClips === undefined ? {} : { allowClips: body.allowClips }),
          ...(body.allowTelegram === undefined ? {} : { allowTelegram: body.allowTelegram }),
          ...(body.allowGuestbook === undefined ? {} : { allowGuestbook: body.allowGuestbook }),
          ...(body.allowGuestSave === undefined ? {} : { allowGuestSave: body.allowGuestSave }),
          ...(body.guestbookOnWall === undefined ? {} : { guestbookOnWall: body.guestbookOnWall }),
          ...(body.guestSignupInvite === undefined
            ? {}
            : { guestSignupInvite: body.guestSignupInvite }),
          ...(body.allowGuestSelfDelete === undefined
            ? {}
            : { allowGuestSelfDelete: body.allowGuestSelfDelete }),
          ...(body.guestSelfDeleteGraceSeconds === undefined
            ? {}
            : { guestSelfDeleteGraceSeconds: body.guestSelfDeleteGraceSeconds }),
          ...(body.retentionDays === undefined ? {} : { retentionDays: body.retentionDays }),
          ...(body.maxPhotosPerGuest === undefined
            ? {}
            : { maxPhotosPerGuest: body.maxPhotosPerGuest }),
          // The one field that is an object, and it is forwarded whole for the same
          // reason the others are forwarded singly: the three choices are one decision,
          // and `eventTheme.ts` judges them together. Nothing here decides whether the
          // palette is legible — that is the domain's answer, and this handler only
          // carries the question.
          // Rebuilt from the fields a theme is, so nothing else the body carried (the
          // photograph's URL and the retired `material`) can reach the domain or the stored JSON.
          ...(body.theme === undefined
            ? {}
            : {
                theme: {
                  accentHue: body.theme.accentHue,
                  fonts: body.theme.fonts,
                  frame: body.theme.frame,
                  ambiance: body.theme.ambiance,
                  ...(body.theme.custom === undefined
                    ? {}
                    : {
                        custom: {
                          ground: body.theme.custom.ground,
                          groundHue: body.theme.custom.groundHue,
                          faces: body.theme.custom.faces,
                        },
                      }),
                },
              }),
          ...(body.wallLanguage === undefined ? {} : { wallLanguage: body.wallLanguage }),
          // Only the keys the body names: the domain merges them into the stored group.
          ...(body.wall === undefined
            ? {}
            : {
                wall: {
                  ...(body.wall.layout === undefined ? {} : { layout: body.wall.layout }),
                  ...(body.wall.slideIntervalMs === undefined
                    ? {}
                    : { slideIntervalMs: body.wall.slideIntervalMs }),
                  // Spec 09. `mixedAnchorMs` is never forwarded: the use case sets it.
                  ...(body.wall.mixedEnabled === undefined
                    ? {}
                    : { mixedEnabled: body.wall.mixedEnabled }),
                  ...(body.wall.mixedWallSeconds === undefined
                    ? {}
                    : { mixedWallSeconds: body.wall.mixedWallSeconds }),
                  ...(body.wall.mixedSlideshowSeconds === undefined
                    ? {}
                    : { mixedSlideshowSeconds: body.wall.mixedSlideshowSeconds }),
                  ...(body.wall.souvenirCounter === undefined
                    ? {}
                    : { souvenirCounter: body.wall.souvenirCounter }),
                  ...(body.wall.newPhotoSignal === undefined
                    ? {}
                    : { newPhotoSignal: body.wall.newPhotoSignal }),
                  ...(body.wall.freshLane === undefined ? {} : { freshLane: body.wall.freshLane }),
                  ...(body.wall.tilt === undefined ? {} : { tilt: body.wall.tilt }),
                  ...(body.wall.showTime === undefined ? {} : { showTime: body.wall.showTime }),
                  ...(body.wall.qrVisible === undefined ? {} : { qrVisible: body.wall.qrVisible }),
                  ...(body.wall.qrScale === undefined ? {} : { qrScale: body.wall.qrScale }),
                  ...(body.wall.qrOnly === undefined ? {} : { qrOnly: body.wall.qrOnly }),
                  ...(body.wall.qrPlacement === undefined
                    ? {}
                    : { qrPlacement: body.wall.qrPlacement }),
                  ...(body.wall.soundEnabled === undefined
                    ? {}
                    : { soundEnabled: body.wall.soundEnabled }),
                  ...(body.wall.soundTone === undefined ? {} : { soundTone: body.wall.soundTone }),
                  ...(body.wall.soundVolume === undefined
                    ? {}
                    : { soundVolume: body.wall.soundVolume }),
                  ...(body.wall.momentEnabled === undefined
                    ? {}
                    : { momentEnabled: body.wall.momentEnabled }),
                },
              }),
          // Only the keys the body names: the domain merges them into the stored group.
          ...(body.guestbookVoice === undefined
            ? {}
            : {
                guestbookVoice: {
                  ...(body.guestbookVoice.enabled === undefined
                    ? {}
                    : { enabled: body.guestbookVoice.enabled }),
                  ...(body.guestbookVoice.sealed === undefined
                    ? {}
                    : { sealed: body.guestbookVoice.sealed }),
                  ...(body.guestbookVoice.opensAtMs === undefined
                    ? {}
                    : { opensAtMs: body.guestbookVoice.opensAtMs }),
                },
              }),
          // Absent leaves the message alone, `null` clears it: never defaulted here.
          ...(body.welcomeMessage === undefined ? {} : { welcomeMessage: body.welcomeMessage }),
          // Spec 23: only the keys the body names; the hour arrives as text and leaves as an instant.
          ...(body.reveal === undefined
            ? {}
            : {
                reveal: {
                  ...(body.reveal.enabled === undefined ? {} : { enabled: body.reveal.enabled }),
                  ...(body.reveal.at === undefined
                    ? {}
                    : { at: body.reveal.at === null ? null : new Date(body.reveal.at) }),
                  ...(body.reveal.film === undefined ? {} : { film: body.reveal.film }),
                },
              }),
        },
      })

      await sendEvent(res, result, { role: scope.role, userId: scope.user.userId })
    }),
  )

  /**
   * `POST /events/:eventSlug/reveal` — "Révéler maintenant" (spec 23).
   *
   * **Any moderator**, like a challenge: the person at the evening with the laptop (the DJ, the
   * witness) is rarely the owner, and the act writes an hour that is now and nothing else. No body:
   * the instant is the server's (`clock.now()`), so a request cannot choose it. The confirmation
   * ("14 photos attendent encore une décision") is the console's; the act is audited and cannot be
   * taken back. **Idempotent**: an evening already revealed answers `200` with the event as it is.
   * A guest's token is a `401` (no session), a non-member a `404`, a frozen client a
   * `403 client.suspended`, all by the use case and `requireCapability`.
   */
  router.post(
    '/events/:eventSlug/reveal',
    requireCapability('moderate', deps),
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)
      eventSlugParams.parse(req.params)

      const result = await usecases.revealEvent({
        eventId: scope.event.id,
        actorId: scope.user.userId,
      })

      await sendEvent(res, result, { role: scope.role, userId: scope.user.userId })
    }),
  )

  router.post(
    '/events/:eventSlug/status',
    requireCapability('manageEvent', deps),
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)
      const body = eventStatusBody.parse(req.body)

      // Which transitions are legal is `Event.transitionTo`'s table, not a check here:
      // the console and the projector must not hold two ideas of what `archived` means.
      const result = await usecases.changeEventStatus({
        eventId: scope.event.id,
        actorId: scope.user.userId,
        status: body.status,
      })

      await sendEvent(res, result, { role: scope.role, userId: scope.user.userId })
    }),
  )

  router.patch(
    '/events/:eventSlug/schedule',
    requireCapability('manageEvent', deps),
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)
      const body = eventScheduleBody.parse(req.body)

      // Parsed into `Date` here and nowhere else: the schema has already established
      // that each string is an ISO-8601 instant with an offset, so this cannot produce
      // an invalid date — and the aggregate refuses one anyway, because a handler is
      // not where that guarantee should live.
      const result = await usecases.scheduleEvent({
        eventId: scope.event.id,
        actorId: scope.user.userId,
        scheduledOpenAt: body.scheduledOpenAt === null ? null : new Date(body.scheduledOpenAt),
        scheduledCloseAt: body.scheduledCloseAt === null ? null : new Date(body.scheduledCloseAt),
      })

      await sendEvent(res, result, { role: scope.role, userId: scope.user.userId })
    }),
  )

  router.post(
    '/events/:eventSlug/join-code',
    requireCapability('rotateJoinCode', deps),
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)

      // The emergency lever: a join link is circulating outside the venue. The old
      // code stops working immediately, and the response carries the new one so the
      // console can reprint the QR without a second request.
      const result = await usecases.rotateJoinCode({
        eventId: scope.event.id,
        actorId: scope.user.userId,
      })

      await sendEvent(res, result, { role: scope.role, userId: scope.user.userId })
    }),
  )

  // ------------------------------------------------- the host's venue photograph --

  /** The multipart part's name. Anything else is `LIMIT_UNEXPECTED_FILE` from multer. */
  const VENUE_PHOTO_FIELD = 'photo'

  /**
   * Memory, for `guestRoutes`' reason: the pipeline re-encodes every byte it accepts, so a
   * temporary file would be written to be read straight back and then cleaned up on every exit.
   * One file, no text parts, and the operator's own per-file ceiling (`MAX_UPLOAD_BYTES`),
   * which is what a phone photograph of a venue is judged against anywhere else in the product.
   * Deliberately **no `fileFilter`**: it could only read the client's MIME type. The format
   * is identified from the bytes, by the pipeline.
   */
  const venuePhotoUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: deps.config.uploads.maxBytes, files: 1, fields: 0 },
  })
  const venuePhotoRateLimiter = venuePhotoLimiter(deps.config.rateLimits.venuePhotosPerHour)
  const venuePhotoDiskGuard = createDiskSpaceGuard({
    checker: deps.diskSpaceChecker,
    paths: deps.config.storage.diskSpacePaths,
    minFreeBytes: deps.config.storage.minFreeDiskBytes,
  })

  /**
   * Put up, or replace, the photograph an ambiance paints behind the evening.
   *
   * Owner only, and **authorised before a byte is buffered**: the role check, then the
   * account's budget, then a slot and the body deadline (as the guests' uploads: the buffer a slow
   * body holds is bounded in count and in time), then the disk guard, and only then the multipart parser. Answers the
   * event, whose theme now carries the photograph's URL, so the settings form shows it with
   * no second request.
   */
  router.put(
    '/events/:eventSlug/venue-photo',
    requireCapability('manageEvent', deps),
    venuePhotoRateLimiter,
    // Rate limit, then slot: the guest routes' order. A `429 upload.busy` therefore spends one unit
    // of the hourly budget (accepted), and a refused caller never takes a slot.
    brandConcurrencyLimiter,
    bodyDeadline,
    venuePhotoDiskGuard,
    multipartBody(venuePhotoUpload.single(VENUE_PHOTO_FIELD)),
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)

      // Absent when the request was not multipart, or named another part: the same thing to
      // a host whose picker silently failed, and never a 201 for nothing.
      if (req.file === undefined) {
        sendError(res, DomainError.invalid('upload.noFiles'))
        return
      }

      const result = await usecases.setVenuePhoto({
        eventId: scope.event.id,
        actorId: scope.user.userId,
        // The bytes and nothing else: the declared name and type are the client's words and
        // reach no layer below this one.
        bytes: req.file.buffer,
      })

      await sendEvent(res, result, { role: scope.role, userId: scope.user.userId })
    }),
  )

  /** Take it down: the ambiance shows its bundled ground again. Owner only, and idempotent. */
  router.delete(
    '/events/:eventSlug/venue-photo',
    requireCapability('manageEvent', deps),
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)

      const result = await usecases.removeVenuePhoto({
        eventId: scope.event.id,
        actorId: scope.user.userId,
      })

      await sendEvent(res, result, { role: scope.role, userId: scope.user.userId })
    }),
  )

  // --------------------------------------------------------- the host's logo (spec 03) --

  /** The multipart part's name. Anything else is `LIMIT_UNEXPECTED_FILE` from multer. */
  const LOGO_FIELD = 'file'

  /**
   * What a logo upload may weigh on the wire: the operator's per-file ceiling (`MAX_UPLOAD_BYTES`),
   * the venue photograph's. A host often has no logo file and takes a photograph of one with their
   * phone, which weighs several megabytes; 2 MiB refused it (Pierre, 02/12/2026). The size of the
   * upload does not reach the disk: the pipeline shrinks it to `LOGO_SPEC`'s box and the stored
   * file stays under `MAX_LOGO_BYTES`. The pixel budget (checked on the header, before any decode)
   * is what bounds the CPU, and the account's budget how often one request can hold this much
   * memory. No `fileFilter`, for the venue photograph's reason: the format is identified from the
   * bytes.
   */
  const logoUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: deps.config.uploads.maxBytes, files: 1, fields: 0 },
  })
  const logoRateLimiter = logoLimiter(deps.config.rateLimits.logosPerHour)

  /**
   * Send, or replace, the event's logo. Owner only, and **authorised before a byte is buffered**:
   * the role, then the account's budget, then a slot and the body deadline, then the disk guard,
   * and only then the multipart parser.
   * Answers the event, whose `brand` now carries the logo's URL.
   */
  router.put(
    '/events/:eventSlug/logo',
    requireCapability('manageEvent', deps),
    logoRateLimiter,
    brandConcurrencyLimiter,
    bodyDeadline,
    venuePhotoDiskGuard,
    multipartBody(logoUpload.single(LOGO_FIELD)),
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)

      if (req.file === undefined) {
        sendError(res, DomainError.invalid('upload.noFiles'))
        return
      }

      const result = await usecases.setEventLogo({
        eventId: scope.event.id,
        actorId: scope.user.userId,
        // The bytes and nothing else: the declared name and type reach no layer below this one.
        bytes: req.file.buffer,
      })

      await sendEvent(res, result, { role: scope.role, userId: scope.user.userId })
    }),
  )

  /** Take the logo down. Owner only, and idempotent. */
  router.delete(
    '/events/:eventSlug/logo',
    requireCapability('manageEvent', deps),
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)

      const result = await usecases.removeEventLogo({
        eventId: scope.event.id,
        actorId: scope.user.userId,
      })

      await sendEvent(res, result, { role: scope.role, userId: scope.user.userId })
    }),
  )

  router.delete(
    '/events/:eventSlug',
    requireCapability('deleteEvent', deps),
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)

      // An entire album, and not undoable. Media first and rows second is the use
      // case's order, and it matters: the row is the only record that the bytes exist.
      const result = await usecases.purgeEvent({
        eventId: scope.event.id,
        actorId: scope.user.userId,
      })

      return sendResultNoContent(res, result)
    }),
  )

  // ------------------------------------------------------------------- guests --

  router.get(
    '/events/:eventSlug/guests',
    requireCapability('moderate', deps),
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)
      // This endpoint takes no parameter, and the empty schema is parsed anyway so that
      // sending one is a 400 rather than a silent no-op. It used to accept
      // `activeWithinMinutes` and discard it — `listGuests` owns what "at the party"
      // means and always used its own window, so a host asking for two hours was
      // answered with five minutes and told nothing.
      guestListQuery.parse(req.query)

      const result = await usecases.listGuests({
        eventId: scope.event.id,
        actorId: scope.user.userId,
      })

      return sendResult(res, result, (response, { guests, activeCount }) =>
        sendJson<GuestListResponseDto>(response, {
          // Revoked guests are included: a removal the host cannot see afterwards
          // looks like a button that did nothing. The count is presence, and excludes
          // them.
          items: guests.map((guest) => toGuestDto(guest)),
          activeCount,
        }),
      )
    }),
  )

  // ----------------------------------------------------------------- statistics --

  router.get(
    '/events/:eventSlug/stats',
    requireCapability('moderate', deps),
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)
      eventStatsQuery.parse(req.query)

      const result = await usecases.getEventStats({
        eventId: scope.event.id,
        actorId: scope.user.userId,
      })

      // no-store: first names and live figures, read again a minute later.
      return sendResult(res, result, (response, stats) => {
        response.setHeader('Cache-Control', 'no-store')
        sendJson<EventStatsResponseDto>(response, toEventStatsDto(stats))
      })
    }),
  )

  router.post(
    '/events/:eventSlug/guests/:guestId/revoke',
    requireCapability('moderate', deps),
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)
      const params = guestParams.parse(req.params)

      const result = await usecases.revokeGuest({
        eventId: scope.event.id,
        actorId: scope.user.userId,
        guestId: asGuestId(params.guestId),
      })

      // Idempotent: this button is pressed on a phone in front of a projector and will
      // be double-tapped. The entity keeps the first timestamp.
      return sendResultNoContent(res, result)
    }),
  )

  // --------------------------------------------------------------- moderators --

  router.get(
    '/events/:eventSlug/moderators',
    requireCapability('inviteModerators', deps),
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)

      const result = await usecases.listModerators({
        eventId: scope.event.id,
        actorId: scope.user.userId,
      })

      return sendResult(res, result, (response, memberships) =>
        sendJson(response, {
          items: memberships.map((membership) => toModeratorDto(membership)),
        }),
      )
    }),
  )

  // Built once for the mount, like every limiter: `express-rate-limit` gives each call its own
  // store.
  const inviteLimiter = invitationIssueLimiter(deps.config.rateLimits.invitationsPerHour)

  router.post(
    '/events/:eventSlug/moderators',
    requireCapability('inviteModerators', deps),
    // After the role, which is what puts an account on the request to key on, and before the
    // body is read: a refused caller costs a counter and nothing else.
    inviteLimiter,
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)
      const body = moderatorInvitationBody.parse(req.body)

      const result = await usecases.registerModerator({
        eventId: scope.event.id,
        actorId: scope.user.userId,
        email: body.email,
        locale: body.locale,
        role: body.role,
      })

      // 201: an invitation now exists. **Nothing else does** — no account, no role — until
      // the person it is for accepts it, so the answer says when it ends and, if no mail went
      // out, hands the host the link to pass on. It is the same for an address that has an
      // account and one that has not. `no-store`: when there is a link, this is the only
      // time it exists outside the host's own message.
      return sendResult(res, result, (response, invited) => {
        response.setHeader('Cache-Control', 'no-store')
        sendJson(response, toInvitationIssuedDto(invited), 201)
      })
    }),
  )

  // Registered before `/moderators/:userId` for readability only: the paths differ in depth.
  router.get(
    '/events/:eventSlug/moderators/invitations',
    requireCapability('inviteModerators', deps),
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)

      const result = await usecases.listModeratorInvitations({
        eventId: scope.event.id,
        actorId: scope.user.userId,
      })

      // `no-store` like the invitation itself: it names the people a host has asked in.
      return sendResult(res, result, (response, invitations) => {
        response.setHeader('Cache-Control', 'no-store')
        sendJson(response, { items: invitations.map((entry) => toModeratorInvitationDto(entry)) })
      })
    }),
  )

  router.delete(
    '/events/:eventSlug/moderators/invitations/:invitationId',
    requireCapability('inviteModerators', deps),
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)
      const params = moderatorInvitationParams.parse(req.params)

      const result = await usecases.revokeModeratorInvitation({
        eventId: scope.event.id,
        actorId: scope.user.userId,
        invitationId: asAccountTokenId(params.invitationId),
      })

      return sendResultNoContent(res, result)
    }),
  )

  router.delete(
    '/events/:eventSlug/moderators/:userId',
    requireCapability('inviteModerators', deps),
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)
      const params = moderatorParams.parse(req.params)

      // The last owner is refused by the use case, not here: an event left unowned has
      // no route back, since inviting is itself an owner's action.
      const result = await usecases.removeMember({
        eventId: scope.event.id,
        actorId: scope.user.userId,
        userId: asUserId(params.userId),
      })

      return sendResultNoContent(res, result)
    }),
  )

  // The owner makes a member co-host, or moderator again. The path stays under `/moderators` for URL
  // stability (the docs call the collection 'members'); the rules are the use case's.
  router.patch(
    '/events/:eventSlug/moderators/:userId',
    requireCapability('manageCohosts', deps),
    asyncHandler(async (req, res) => {
      const scope = hostScopeOf(req)
      const params = moderatorParams.parse(req.params)
      const body = changeMemberRoleBody.parse(req.body)

      const result = await usecases.changeMemberRole({
        eventId: scope.event.id,
        actorId: scope.user.userId,
        userId: asUserId(params.userId),
        role: body.role,
      })

      return sendResult(res, result, (response, changed) => sendJson(response, changed))
    }),
  )

  return router
}
