import { type RequestHandler, Router } from 'express'
import type { ClientCeilingsInput } from '../../../domain/clients/clientCeilings'
import {
  asAccountTokenId,
  asClientId,
  asEventId,
  asGuestbookEntryId,
  asPhotoId,
  asUserId,
} from '../../../domain/shared/ids'
import { DomainError } from '../../../domain/shared/errors'
import { asyncHandler } from '../middleware/asyncHandler'
import { requireOperator, requireSecondFactor, requireStepUp } from '../middleware/authz'
import {
  invitationIssueLimiter,
  SITE_LOOKUPS_PER_ACCOUNT_PER_MINUTE,
  SITE_LOOKUPS_PER_ADDRESS_PER_MINUTE,
  siteLookupAccountLimiter,
  siteLookupAddressLimiter,
} from '../middleware/rateLimit'
import { userOf } from '../middleware/scope'
import { toSiteActivationDto } from '../presenters/activationPresenter'
import { toSiteClientStatsDto } from '../presenters/siteClientStatsPresenter'
import { toSiteStatsDto } from '../presenters/siteStatsPresenter'
import { toClientDefaultsDto } from '../presenters/clientDefaultsPresenter'
import { toSiteDiagnosticDto } from '../presenters/diagnosticPresenter'
import { toSiteServerDto } from '../presenters/serverStatusPresenter'
import {
  toClientCeilingsChangedDto,
  toOperatorInvitationDto,
  toOperatorPasswordResetDto,
  toProvisionedClientDto,
  toSiteAccountPageDto,
  toSiteAuditPageDto,
  toSiteClientPageDto,
  toSiteEventPageDto,
} from '../presenters/siteOverviewPresenter'
import type { SiteFeedbackListDto, SiteFeedbackStatusPatch } from '../presenters/dto'
import { toSiteFeedbackDto } from '../presenters/feedbackPresenter'
import {
  toSiteSignupOriginsDto,
  toSiteSignupPageDto,
  toSiteSignupPagesDto,
} from '../presenters/signupOperatorPresenter'
import {
  toSiteAnnouncementListDto,
  toSiteAnnouncementSentDto,
} from '../presenters/hostAnnouncementPresenter'
import { sendError, sendJson, sendResult, sendResultNoContent } from '../presenters/send'
import {
  toSiteEventLookupDto,
  toSiteEventStateDto,
  toSiteGuestbookStateDto,
  toSitePhotoStateDto,
} from '../presenters/takedownPresenter'
import {
  accountIdParams,
  approveSignupBody,
  type CeilingsBody,
  clientIdParams,
  eventIdParams,
  hostAnnouncementBody,
  hostNoticeBody,
  offboardClientBody,
  operatorTakedownBody,
  operatorActBody,
  operatorInvitationBody,
  operatorPasswordResetBody,
  guestbookEntryIdParams,
  photoIdParams,
  provisionClientBody,
  refuseSignupBody,
  siteEventLookupQuery,
  renameClientBody,
  setCeilingsBody,
  siteAccountsQuery,
  siteActivationQuery,
  siteServerQuery,
  siteStatsQuery,
  siteAuditQuery,
  siteClientEventsQuery,
  siteClientsQuery,
  feedbackIdParams,
  feedbackStatusBody,
  signupIdParams,
  siteSignupsQuery,
} from '../schemas/siteSchemas'
import type { HttpUseCases, RouteDeps } from '../useCases'

/**
 * The operator's own namespace: `/api/site/*` (docs/ROADMAP.md §10.9; free plan G2-14, paid plan
 * P3-13).
 *
 * **The gate belongs to the namespace, not to a route.** `requireOperator` is applied
 * with `router.use`, ahead of anything this router will ever carry, so a route added here
 * is behind it the day it is written, whether or not its author remembered the gate
 * exists. The alternative — one `requireOperator` per route, the way `requireCapability` is
 * written on the event routes — is a rule every future author has to restate, and the
 * route that forgets it is the one that hands a client list to anybody signed in.
 *
 * **What it carries.** What an operator reads of the box, **content-free** (`SiteOverview`, roadmap
 * §10.4): the clients with their ceilings and what they use, one client's events as shapes and
 * sizes, the accounts, and the audit log. And what an operator does to a client and its owner:
 * open a client and invite its owner, rename it, change its ceilings (with a reason), invite
 * somebody into it, and reset an account's password. Every one of the writes is `requireStepUp`
 * (G2-13): the person at the keyboard confirmed with their password, and a fresh code where the box
 * has one, within the last five minutes. **That is stricter than the plan's table**, which puts the
 * step-up on the irreversible acts only; a console that has to prompt once before a session of
 * writes is the cheaper side of that trade, and a route that writes with a stolen session cookie
 * is the dearer.
 *
 * **The operator guard is the use cases', not this file's** (R1, R2: SECURITY.md §20). An
 * invitation into a client with an event or a member waits for an owner, a reset is mailed and
 * never shown, and each of those use cases reads the caller's site role from storage itself. What
 * this router must not do is get round them: **no answer here carries a token or a link where a
 * mailer delivered**, and the sweep in `siteRoutes.escalation.test.ts` holds that after every
 * mutation, together with "the operator, and anybody it invited without an approval, is a stranger
 * to every event of the client".
 *
 * What this router may **not** do is reach into anybody's event. `requireOperator` grants
 * the box, never an evening — see `middleware/authz.ts` — and a handler here that read a
 * photograph or a moderation queue would be §10.6's support access without its time-box,
 * its announcement or its audit trail. It reads no `EventRepository`: it is handed fifteen use
 * cases (`SiteRouteDeps`), and the ones it calls take a client's id, an account's id and a read
 * model that has no content in it.
 *
 * An operator whose request matches none of the routes falls through: `requireOperator` calls
 * `next()`, this router has nothing to match, and `buildServer`'s `apiNotFound` answers
 * `404 route.notFound` exactly as it would anywhere else under `/api`.
 *
 * Whether the router exists at all is `buildServer`'s decision, from `SITE_ADMIN`; nothing
 * in here reads the switch, because nothing in here needs to.
 */

/**
 * What the operator's router is handed: the gates' own dependencies, and **the twenty-one use cases it
 * calls and no others**. It is not given the whole bag, so a handler that reached for
 * `getEventBySlug`, a moderation queue or a photograph would not compile; `deps` is there for
 * `requireOperator` and its siblings, and no handler here reads `deps.events`.
 */
export interface SiteRouteDeps extends Pick<RouteDeps, 'deps'> {
  readonly usecases: Pick<
    HttpUseCases,
    | 'listSiteClients'
    | 'listSiteClientEvents'
    | 'getSiteClientStats'
    | 'listSiteAccounts'
    | 'listSiteAudit'
    | 'getActivationFunnel'
    | 'getSiteStats'
    | 'getDiagnostic'
    | 'getServerStatus'
    | 'provisionClientOwner'
    | 'renameClient'
    | 'setClientCeilings'
    | 'suspendClient'
    | 'resumeClient'
    | 'setPhotoTakedown'
    | 'setGuestbookTakedown'
    | 'getSiteGuestbookState'
    | 'lookupSiteEvents'
    | 'getSiteEventState'
    | 'getSitePhotoState'
    | 'setEventTakedown'
    | 'setEventPurgeHold'
    | 'offboardClient'
    | 'eraseClient'
    | 'disableAccount'
    | 'enableAccount'
    | 'deleteAccount'
    | 'inviteToClientAsOperator'
    | 'issuePasswordResetForAccount'
    | 'listSignupsForOperator'
    | 'getSignupOrigins'
    | 'getSiteSignupPages'
    | 'sendHostAnnouncement'
    | 'listHostAnnouncements'
    | 'listSiteFeedback'
    | 'setSiteFeedbackStatus'
    | 'deleteSiteFeedback'
    | 'approveSignup'
    | 'refuseSignup'
  >
}

/**
 * A ceilings patch as the use case reads it: **a key the body did not carry is absent**, not
 * `undefined`, because an absent key keeps the client's value and an explicit `null` removes the
 * ceiling. Written key by key so that a tenth ceiling is a decision here and not a field the
 * parser quietly dropped (`ClientCeilingsProps` would refuse the typo at compile time).
 */
const ceilingsPatchOf = (body: CeilingsBody): ClientCeilingsInput => ({
  ...(body.maxEvents === undefined ? {} : { maxEvents: body.maxEvents }),
  ...(body.maxTotalBytes === undefined ? {} : { maxTotalBytes: body.maxTotalBytes }),
  ...(body.maxEventQuotaBytes === undefined ? {} : { maxEventQuotaBytes: body.maxEventQuotaBytes }),
  ...(body.maxRetentionDays === undefined ? {} : { maxRetentionDays: body.maxRetentionDays }),
  ...(body.clipsAllowed === undefined ? {} : { clipsAllowed: body.clipsAllowed }),
  ...(body.booksAllowed === undefined ? {} : { booksAllowed: body.booksAllowed }),
  ...(body.channelsAllowed === undefined ? {} : { channelsAllowed: body.channelsAllowed }),
  ...(body.liveAllowed === undefined ? {} : { liveAllowed: body.liveAllowed }),
  ...(body.maxLiveDays === undefined ? {} : { maxLiveDays: body.maxLiveDays }),
  ...(body.maxEventsPerPeriod === undefined ? {} : { maxEventsPerPeriod: body.maxEventsPerPeriod }),
  ...(body.periodStartedAt === undefined ? {} : { periodStartedAt: body.periodStartedAt }),
})

/**
 * How many times a minute one operator account may read each of the three signup listings.
 *
 * **Not the lookup's budget.** `/events/lookup` answers about a credential and keeps ten a minute; these
 * answer the console's own pages, where one visit of "Signups" reads the listing more than once (the
 * navigation's badge, the page) and an operator moves between tabs freely. The figure is far above what
 * a person can browse and still ends a runaway client. Each route has its own counter.
 */
export const SITE_SIGNUP_READS_PER_ACCOUNT_PER_MINUTE = 300

export const siteRoutes = ({ deps, usecases }: SiteRouteDeps): Router => {
  const router = Router()
  const inviteLimiter = invitationIssueLimiter(deps.config.rateLimits.invitationsPerHour)

  /** The hosts' feedback routes (spec 43) answer `404 feature.unavailable` while `HOST_FEEDBACK` is off. */
  const feedbackAvailable: RequestHandler = (_req, res, next) => {
    if (deps.config.hostFeedback) {
      next()
      return
    }
    res.setHeader('Cache-Control', 'no-store')
    sendError(res, DomainError.notFound('feature.unavailable'))
  }

  // First, and for every method and every path under the mount point. Nothing may be
  // registered above this line.
  router.use(requireOperator(deps))

  // Second, and only for an operator: on a box with `REQUIRE_OPERATOR_2FA` a session that has not
  // passed the second factor reaches nothing below (G2-13 / P3-15). After `requireOperator` so a
  // stranger is told `auth.forbidden` and nothing about second factors. Off, it does nothing.
  router.use(requireSecondFactor(deps))

  /**
   * The ceilings a new client starts with (`NEW_CLIENT_*`, G2-18), for the console to pre-fill
   * the form that provisions one. **Configuration, not content**: it names no client, no event
   * and no account, and reads nothing from storage. `no-store`, because it describes the
   * instance's policy to whoever is signed in and a shared cache has no business holding it.
   */
  router.get('/client-defaults', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.json(toClientDefaultsDto(deps.config.newClientCeilings))
  })

  // ------------------------------------------------------------------------ reads --
  //
  // Every read is `no-store`: what an operator sees of the box moves with every upload and is
  // nobody's to keep in a shared cache.

  /** Every client with its ceilings and what it uses, newest first. */
  router.get(
    '/clients',
    asyncHandler(async (req, res) => {
      const query = siteClientsQuery.parse(req.query)

      const result = await usecases.listSiteClients({
        ...(query.after === undefined ? {} : { after: asClientId(query.after) }),
        ...(query.limit === undefined ? {} : { limit: query.limit }),
      })

      res.setHeader('Cache-Control', 'no-store')
      sendResult(res, result, (response, page) => sendJson(response, toSiteClientPageDto(page)))
    }),
  )

  /** One client's events, as shapes and sizes: never a name, a slug, a join code or a photograph. */
  router.get(
    '/clients/:clientId/events',
    asyncHandler(async (req, res) => {
      const params = clientIdParams.parse(req.params)
      const query = siteClientEventsQuery.parse(req.query)

      const result = await usecases.listSiteClientEvents({
        clientId: asClientId(params.clientId),
        ...(query.after === undefined ? {} : { after: asEventId(query.after) }),
        ...(query.limit === undefined ? {} : { limit: query.limit }),
      })

      res.setHeader('Cache-Control', 'no-store')
      sendResult(res, result, (response, page) => sendJson(response, toSiteEventPageDto(page)))
    }),
  )

  /**
   * One client's figures (spec 44, track C): totals over its events and one entry per event of the page
   * `/events` would answer for the same `after` and `limit`. Counts only.
   */
  router.get(
    '/clients/:clientId/stats',
    asyncHandler(async (req, res) => {
      const params = clientIdParams.parse(req.params)
      const query = siteClientEventsQuery.parse(req.query)

      const result = await usecases.getSiteClientStats({
        clientId: asClientId(params.clientId),
        ...(query.after === undefined ? {} : { after: asEventId(query.after) }),
        ...(query.limit === undefined ? {} : { limit: query.limit }),
      })

      res.setHeader('Cache-Control', 'no-store')
      sendResult(res, result, (response, stats) => sendJson(response, toSiteClientStatsDto(stats)))
    }),
  )

  /** Every account: its address, whether it may sign in, what it belongs to. Never its hash. */
  router.get(
    '/accounts',
    asyncHandler(async (req, res) => {
      const query = siteAccountsQuery.parse(req.query)

      const result = await usecases.listSiteAccounts({
        ...(query.after === undefined ? {} : { after: asUserId(query.after) }),
        ...(query.limit === undefined ? {} : { limit: query.limit }),
      })

      res.setHeader('Cache-Control', 'no-store')
      sendResult(res, result, (response, page) => sendJson(response, toSiteAccountPageDto(page)))
    }),
  )

  /** The activation funnel: counts over a period, no row, no name, no address. */
  router.get(
    '/activation',
    asyncHandler(async (req, res) => {
      const query = siteActivationQuery.parse(req.query)

      const result = await usecases.getActivationFunnel(
        query.period === undefined ? {} : { period: query.period },
      )

      res.setHeader('Cache-Control', 'no-store')
      sendResult(res, result, (response, funnel) => sendJson(response, toSiteActivationDto(funnel)))
    }),
  )

  /**
   * The instance statistics (spec 44): what the box received, in which language, how big its evenings were,
   * how its albums and accounts stand. Counts, sizes and instants only.
   */
  router.get(
    '/stats',
    asyncHandler(async (req, res) => {
      const query = siteStatsQuery.parse(req.query)

      const result = await usecases.getSiteStats(
        query.period === undefined ? {} : { period: query.period },
      )

      res.setHeader('Cache-Control', 'no-store')
      sendResult(res, result, (response, stats) => sendJson(response, toSiteStatsDto(stats)))
    }),
  )

  /**
   * The diagnostic: which optional capability works. Booleans and enums only. `req.secure` is the
   * request as seen after the proxy (`trust proxy`), the one fact the configuration cannot give.
   */
  router.get(
    '/diagnostic',
    asyncHandler(async (req, res) => {
      const result = await usecases.getDiagnostic({ requestSecure: req.secure })

      res.setHeader('Cache-Control', 'no-store')
      sendResult(res, result, (response, diagnostic) =>
        sendJson(response, toSiteDiagnosticDto(diagnostic)),
      )
    }),
  )

  /**
   * The server monitor (spec 44): the room on the disks, the memory, the load, the gates, the services
   * and a day of curves. Closed vocabulary only, see `SERVER_STATUS_SHAPE`: no path, host or address.
   * `req.secure` feeds the HTTPS pill, as it does for the diagnostic.
   */
  router.get(
    '/server',
    asyncHandler(async (req, res) => {
      siteServerQuery.parse(req.query)

      const result = await usecases.getServerStatus({ requestSecure: req.secure })

      res.setHeader('Cache-Control', 'no-store')
      sendResult(res, result, (response, status) => sendJson(response, toSiteServerDto(status)))
    }),
  )

  /** The audit log: the whole box, or one client's with `clientId`. */
  router.get(
    '/audit',
    asyncHandler(async (req, res) => {
      const query = siteAuditQuery.parse(req.query)

      const result = await usecases.listSiteAudit({
        ...(query.clientId === undefined ? {} : { clientId: asClientId(query.clientId) }),
        ...(query.before === undefined ? {} : { before: query.before }),
        ...(query.limit === undefined ? {} : { limit: query.limit }),
      })

      res.setHeader('Cache-Control', 'no-store')
      sendResult(res, result, (response, page) => sendJson(response, toSiteAuditPageDto(page)))
    }),
  )

  /**
   * The signup requests, one state at a time (spec 31): the confirmed ones only, newest first, decided ones
   * over the last 30 days, with `pendingCount` for the console's badge and an opaque `next` cursor.
   */
  router.get(
    '/signups',
    siteLookupAccountLimiter(SITE_SIGNUP_READS_PER_ACCOUNT_PER_MINUTE),
    asyncHandler(async (req, res) => {
      const query = siteSignupsQuery.parse(req.query)

      const result = await usecases.listSignupsForOperator({
        status: query.status,
        ...(query.limit === undefined ? {} : { limit: query.limit }),
        ...(query.before === undefined ? {} : { before: query.before }),
      })

      res.setHeader('Cache-Control', 'no-store')
      sendResult(res, result, (response, page) => sendJson(response, toSiteSignupPageDto(page)))
    }),
  )

  /**
   * Where the signups come from (the "Create your wall" line): per origin, the requests and the accounts opened over
   * the last 30 days and since the start. Numbers only, from anonymous counters that outlive the requests.
   */
  router.get(
    '/signups/origins',
    siteLookupAccountLimiter(SITE_SIGNUP_READS_PER_ACCOUNT_PER_MINUTE),
    asyncHandler(async (_req, res) => {
      const result = await usecases.getSignupOrigins()

      res.setHeader('Cache-Control', 'no-store')
      sendResult(res, result, (response, counts) =>
        sendJson(response, toSiteSignupOriginsDto(counts)),
      )
    }),
  )

  /**
   * Which pages of the showcase site the signups start from: the busiest twenty, with the requests and the accounts
   * opened over the last 30 days and since the start. Numbers only, from anonymous counters that outlive the requests.
   */
  router.get(
    '/signups/pages',
    siteLookupAccountLimiter(SITE_SIGNUP_READS_PER_ACCOUNT_PER_MINUTE),
    asyncHandler(async (_req, res) => {
      const result = await usecases.getSiteSignupPages()

      res.setHeader('Cache-Control', 'no-store')
      sendResult(res, result, (response, counts) =>
        sendJson(response, toSiteSignupPagesDto(counts)),
      )
    }),
  )

  /**
   * The announcements the operator wrote to the hosts, newest first, each with how many accounts it reached, and how many
   * accounts one written now would be owed to (spec 32, A8). No text of a host and no address: the operator's own words and
   * numbers.
   */
  router.get(
    '/announcements',
    asyncHandler(async (_req, res) => {
      const list = await usecases.listHostAnnouncements()

      res.setHeader('Cache-Control', 'no-store')
      sendJson(res, toSiteAnnouncementListDto(list))
    }),
  )

  /**
   * The hosts' feedback (spec 43), withdrawn traces first and then newest first, at most 200 rows. It is what hosts
   * chose to tell the operator, so it is read **here and nowhere else**; a trace says no text, no name and no occasion.
   * `404 feature.unavailable` while `HOST_FEEDBACK` is off.
   */
  router.get(
    '/feedback',
    feedbackAvailable,
    asyncHandler(async (_req, res) => {
      const rows = await usecases.listSiteFeedback()

      res.setHeader('Cache-Control', 'no-store')
      sendJson<SiteFeedbackListDto>(res, { items: rows.map(toSiteFeedbackDto) })
    }),
  )

  // ----------------------------------------------------------------------- writes --
  //
  // `requireStepUp` first on every one, so a session that has not confirmed is told so before
  // its body is read, and a body is never parsed for a caller who may not send it.

  /**
   * Opens a client and invites its owner (`provisionClientOwner`). The client is created with no
   * member and no event, and its owner arrives by a link that opens an account only once accepted.
   * The answer carries that link **only when no mail went out**; where a mailer delivers it holds
   * an id and a date.
   */
  router.post(
    '/clients',
    requireStepUp(deps),
    asyncHandler(async (req, res) => {
      const operator = userOf(req).userId
      const body = provisionClientBody.parse(req.body)

      const result = await usecases.provisionClientOwner({
        clientName: body.clientName,
        ownerEmail: body.ownerEmail,
        locale: body.locale,
        ...(body.ceilings === undefined ? {} : { ceilings: ceilingsPatchOf(body.ceilings) }),
        createdBy: operator,
      })

      res.setHeader('Cache-Control', 'no-store')
      sendResult(res, result, (response, provisioned) =>
        sendJson(response, toProvisionedClientDto(provisioned), 201),
      )
    }),
  )

  /** Renames a client. `client.renamed` is written, and names neither the old name nor the new. */
  router.patch(
    '/clients/:clientId',
    requireStepUp(deps),
    asyncHandler(async (req, res) => {
      const operator = userOf(req).userId
      const params = clientIdParams.parse(req.params)
      const body = renameClientBody.parse(req.body)

      const result = await usecases.renameClient({
        clientId: asClientId(params.clientId),
        name: body.name,
        actor: { kind: 'operator', userId: operator },
      })

      sendResultNoContent(res, result)
    }),
  )

  /**
   * Changes what a client may do. **The reason is mandatory**: without one the answer is `400`
   * and nothing is read or written. A patch, not a replacement: a key left out keeps the client's
   * value and an explicit `null` removes that ceiling.
   */
  router.put(
    '/clients/:clientId/ceilings',
    requireStepUp(deps),
    asyncHandler(async (req, res) => {
      const operator = userOf(req).userId
      const params = clientIdParams.parse(req.params)
      const body = setCeilingsBody.parse(req.body)

      const result = await usecases.setClientCeilings({
        clientId: asClientId(params.clientId),
        ceilings: ceilingsPatchOf(body.ceilings),
        reason: body.reason,
        actor: { kind: 'operator', userId: operator },
      })

      res.setHeader('Cache-Control', 'no-store')
      sendResult(res, result, (response, client) =>
        sendJson(response, toClientCeilingsChangedDto(client)),
      )
    }),
  )

  /**
   * Freezes a client (roadmap §10.7). Its public surfaces answer as an unknown event does, its
   * members may read and may not write, and an open live feed closes at its next heartbeat. No
   * account is disabled and no medium is touched, so `resume` restores exactly what was there.
   * Idempotent: `204` also for a client that is already suspended, and one line only.
   */
  router.post(
    '/clients/:clientId/suspend',
    requireStepUp(deps),
    asyncHandler(async (req, res) => {
      const operator = userOf(req).userId
      const params = clientIdParams.parse(req.params)
      const body = hostNoticeBody.parse(req.body ?? {})

      const result = await usecases.suspendClient({
        clientId: asClientId(params.clientId),
        actor: { kind: 'operator', userId: operator },
        notifyHost: body.notifyHost,
        hostReason: body.hostReason,
      })

      sendResultNoContent(res, result)
    }),
  )

  /** Lifts a suspension. Idempotent, like `suspend`. */
  router.post(
    '/clients/:clientId/resume',
    requireStepUp(deps),
    asyncHandler(async (req, res) => {
      const operator = userOf(req).userId
      const params = clientIdParams.parse(req.params)
      const body = hostNoticeBody.parse(req.body ?? {})

      const result = await usecases.resumeClient({
        clientId: asClientId(params.clientId),
        actor: { kind: 'operator', userId: operator },
        notifyHost: body.notifyHost,
        hostReason: body.hostReason,
      })

      sendResultNoContent(res, result)
    }),
  )

  // ------------------------------------------------- remove without viewing (S5) --
  //
  // Reads first: which event is this, and is it down or held. Ids, a status and instants, never a
  // name, a slug or a join code, so the operator can act on what a report named without being
  // shown it.

  /**
   * Which event does a slug, a join code, an address or an exact name name? At most twenty, each
   * as ids, a status and two instants. Registered before `/events/:eventId` so `lookup` is not read
   * as an id.
   */
  router.get(
    '/events/lookup',
    // Before the handler, and so before anything is read: a join code is a bearer credential.
    siteLookupAddressLimiter(SITE_LOOKUPS_PER_ADDRESS_PER_MINUTE),
    siteLookupAccountLimiter(SITE_LOOKUPS_PER_ACCOUNT_PER_MINUTE),
    asyncHandler(async (req, res) => {
      const query = siteEventLookupQuery.parse(req.query)

      // One line per lookup, **who and how long, never what**: the log is not where a guessed
      // code or a name belongs. The act is read, not written, so it is not in the audit log.
      req.context.logger.info('an operator looked up an event', {
        operator: userOf(req).userId,
        queryLength: query.q.trim().length,
      })

      const result = await usecases.lookupSiteEvents({ query: query.q })

      res.setHeader('Cache-Control', 'no-store')
      sendResult(res, result, (response, states) =>
        sendJson(response, toSiteEventLookupDto(states)),
      )
    }),
  )

  /** One event's state by id. */
  router.get(
    '/events/:eventId',
    asyncHandler(async (req, res) => {
      const params = eventIdParams.parse(req.params)

      const result = await usecases.getSiteEventState({ eventId: asEventId(params.eventId) })

      res.setHeader('Cache-Control', 'no-store')
      sendResult(res, result, (response, state) => sendJson(response, toSiteEventStateDto(state)))
    }),
  )

  /** Where a photograph is and whether it is down, by its id alone. */
  router.get(
    '/photos/:photoId',
    asyncHandler(async (req, res) => {
      const params = photoIdParams.parse(req.params)

      const result = await usecases.getSitePhotoState({ photoId: asPhotoId(params.photoId) })

      res.setHeader('Cache-Control', 'no-store')
      sendResult(res, result, (response, state) => sendJson(response, toSitePhotoStateDto(state)))
    }),
  )

  //
  // By id, with a mandatory reason, and **never an answer that holds a row**: `204`, or a refusal.
  // The operator names a photograph or an event and says why; it is not shown one, and it does not
  // need to be to take it down (runbook `retrait-sans-visualisation.md`). Each writes one audit
  // line that is not in the client's own trail, and is idempotent.

  /**
   * Takes one photograph down by its id: gone from the wall, the guest feed, a gallery link and
   * every host view at once, and every screen is told. The row and its bytes are kept. `404
   * photo.notFound` for an id nobody holds, `400 audit.reasonInvalid` without a reason.
   */
  router.post(
    '/photos/:photoId/take-down',
    requireStepUp(deps),
    asyncHandler(async (req, res) => {
      const params = photoIdParams.parse(req.params)
      const body = operatorTakedownBody.parse(req.body)

      const result = await usecases.setPhotoTakedown({
        photoId: asPhotoId(params.photoId),
        down: true,
        reason: body.reason,
        notifyHost: body.notifyHost,
        hostReason: body.hostReason,
        actor: { kind: 'operator', userId: userOf(req).userId },
      })

      sendResultNoContent(res, result)
    }),
  )

  /** Puts a taken-down photograph back, which the host's own moderation state decides the look of. */
  router.post(
    '/photos/:photoId/restore',
    requireStepUp(deps),
    asyncHandler(async (req, res) => {
      const params = photoIdParams.parse(req.params)
      const body = operatorActBody.parse(req.body)

      const result = await usecases.setPhotoTakedown({
        photoId: asPhotoId(params.photoId),
        down: false,
        reason: body.reason,
        actor: { kind: 'operator', userId: userOf(req).userId },
      })

      sendResultNoContent(res, result)
    }),
  )

  /** Where a guestbook message is and whether it is down, by its id alone: never its text. */
  router.get(
    '/guestbook-entries/:entryId',
    asyncHandler(async (req, res) => {
      const params = guestbookEntryIdParams.parse(req.params)

      const result = await usecases.getSiteGuestbookState({
        entryId: asGuestbookEntryId(params.entryId),
      })

      res.setHeader('Cache-Control', 'no-store')
      sendResult(res, result, (response, state) =>
        sendJson(response, toSiteGuestbookStateDto(state)),
      )
    }),
  )

  /**
   * Takes one guestbook message down by its id, **without reading it**: gone from the wall, the
   * host's queue, the guest's own list and the export, and every screen is told. The row is kept
   * and still counts for its guest's ceiling. `404 guestbook.notFound` for an id nobody holds.
   */
  router.post(
    '/guestbook-entries/:entryId/take-down',
    requireStepUp(deps),
    asyncHandler(async (req, res) => {
      const params = guestbookEntryIdParams.parse(req.params)
      const body = operatorTakedownBody.parse(req.body)

      const result = await usecases.setGuestbookTakedown({
        entryId: asGuestbookEntryId(params.entryId),
        down: true,
        reason: body.reason,
        notifyHost: body.notifyHost,
        hostReason: body.hostReason,
        actor: { kind: 'operator', userId: userOf(req).userId },
      })

      sendResultNoContent(res, result)
    }),
  )

  /** Puts a taken-down guestbook message back. */
  router.post(
    '/guestbook-entries/:entryId/restore',
    requireStepUp(deps),
    asyncHandler(async (req, res) => {
      const params = guestbookEntryIdParams.parse(req.params)
      const body = operatorActBody.parse(req.body)

      const result = await usecases.setGuestbookTakedown({
        entryId: asGuestbookEntryId(params.entryId),
        down: false,
        reason: body.reason,
        actor: { kind: 'operator', userId: userOf(req).userId },
      })

      sendResultNoContent(res, result)
    }),
  )

  /**
   * Takes a whole event down by its id: every surface that serves it, a host's own included,
   * answers as for an event that does not exist, and an open stream ends. Retention is **not**
   * stopped by this (that is the purge hold).
   */
  router.post(
    '/events/:eventId/take-down',
    requireStepUp(deps),
    asyncHandler(async (req, res) => {
      const params = eventIdParams.parse(req.params)
      const body = operatorTakedownBody.parse(req.body)

      const result = await usecases.setEventTakedown({
        eventId: asEventId(params.eventId),
        down: true,
        reason: body.reason,
        notifyHost: body.notifyHost,
        hostReason: body.hostReason,
        actor: { kind: 'operator', userId: userOf(req).userId },
      })

      sendResultNoContent(res, result)
    }),
  )

  /** Puts a taken-down event back. */
  router.post(
    '/events/:eventId/restore',
    requireStepUp(deps),
    asyncHandler(async (req, res) => {
      const params = eventIdParams.parse(req.params)
      const body = operatorActBody.parse(req.body)

      const result = await usecases.setEventTakedown({
        eventId: asEventId(params.eventId),
        down: false,
        reason: body.reason,
        actor: { kind: 'operator', userId: userOf(req).userId },
      })

      sendResultNoContent(res, result)
    }),
  )

  /**
   * Holds an event's purge, to preserve evidence: the retention sweep skips it and neither its
   * host's purge nor the deletion of one of its photographs goes through. Hides nothing.
   */
  router.post(
    '/events/:eventId/purge-hold',
    requireStepUp(deps),
    asyncHandler(async (req, res) => {
      const params = eventIdParams.parse(req.params)
      const body = operatorActBody.parse(req.body)

      const result = await usecases.setEventPurgeHold({
        eventId: asEventId(params.eventId),
        held: true,
        reason: body.reason,
        actor: { kind: 'operator', userId: userOf(req).userId },
      })

      sendResultNoContent(res, result)
    }),
  )

  /** Releases that hold: the event is due again at its own deadline. */
  router.post(
    '/events/:eventId/purge-release',
    requireStepUp(deps),
    asyncHandler(async (req, res) => {
      const params = eventIdParams.parse(req.params)
      const body = operatorActBody.parse(req.body)

      const result = await usecases.setEventPurgeHold({
        eventId: asEventId(params.eventId),
        held: false,
        reason: body.reason,
        actor: { kind: 'operator', userId: userOf(req).userId },
      })

      sendResultNoContent(res, result)
    }),
  )

  /**
   * Ends a client's engagement (roadmap §10.7): live events closed, drafts archived, the client
   * frozen, and its albums given a purge date `graceDays` away, after which the retention sweep
   * purges them and finalises the client. Idempotent: `204` also for a client already being
   * offboarded, which keeps its first date. `400 client.graceInvalid` outside 1 to 365 days.
   */
  router.post(
    '/clients/:clientId/offboard',
    requireStepUp(deps),
    asyncHandler(async (req, res) => {
      const operator = userOf(req).userId
      const params = clientIdParams.parse(req.params)
      const body = offboardClientBody.parse(req.body)

      const result = await usecases.offboardClient({
        clientId: asClientId(params.clientId),
        actor: { kind: 'operator', userId: operator },
        graceDays: body.graceDays,
        notifyHost: body.notifyHost,
        hostReason: body.hostReason,
      })

      sendResultNoContent(res, result)
    }),
  )

  /**
   * Deletes a client **at once**, with everything it holds (`eraseClient`): its events and their media, its
   * signup request, the accounts that were only its own, and the client. Not undoable, which is why it asks for a
   * step-up like every write. The host is told by e-mail unless `notifyHost` is `false`. `409 client.purgeHeld`
   * while one of its events is under a purge hold, `404 client.notFound`, `500 client.eraseIncomplete` when it
   * could not finish (the client stays frozen and due; asking again, or the next sweep, finishes it).
   */
  router.post(
    '/clients/:clientId/erase',
    requireStepUp(deps),
    asyncHandler(async (req, res) => {
      const operator = userOf(req).userId
      const params = clientIdParams.parse(req.params)
      const body = hostNoticeBody.parse(req.body ?? {})

      const result = await usecases.eraseClient({
        clientId: asClientId(params.clientId),
        actor: { kind: 'operator', userId: operator },
        notifyHost: body.notifyHost,
        hostReason: body.hostReason,
      })

      sendResultNoContent(res, result)
    }),
  )

  /**
   * Invites somebody into a client's account (the operator guard's **R1**). Into a client that has
   * an event or a member the invitation is written as waiting and opens nothing until one of its
   * owners approves it; the answer says which (`pendingApproval`). The link is in the answer only
   * where no mail went out.
   */
  router.post(
    '/clients/:clientId/invitations',
    requireStepUp(deps),
    asyncHandler(async (req, res) => {
      const operator = userOf(req).userId
      const params = clientIdParams.parse(req.params)
      const body = operatorInvitationBody.parse(req.body)

      const result = await usecases.inviteToClientAsOperator({
        actorId: operator,
        clientId: asClientId(params.clientId),
        email: body.email,
        role: body.role,
        locale: body.locale,
      })

      res.setHeader('Cache-Control', 'no-store')
      sendResult(res, result, (response, invitation) =>
        sendJson(response, { invitation: toOperatorInvitationDto(invitation) }, 201),
      )
    }),
  )

  /**
   * Resets an account's password (the operator guard's **R2**). It is **mailed to the address on
   * record and never shown**: the answer says that it went, and holds no token, no link and no
   * address. A box with no mail relay refuses (`409 reset.mailerRequired`) unless it opted into
   * `copyLinkWithOwnerApproval`, where the first call writes a request another owner of the
   * account's client approves (`POST /api/client/password-resets/:requestId/approve`) and a second,
   * carrying `approvalId`, is the one call in the product that can hand an operator a link.
   */
  router.post(
    '/accounts/:userId/password-reset',
    requireStepUp(deps),
    asyncHandler(async (req, res) => {
      const operator = userOf(req).userId
      const params = accountIdParams.parse(req.params)
      const body = operatorPasswordResetBody.parse(req.body)

      const result = await usecases.issuePasswordResetForAccount({
        actorId: operator,
        userId: asUserId(params.userId),
        locale: body.locale,
        ...(body.approvalId === undefined ? {} : { approvalId: asAccountTokenId(body.approvalId) }),
      })

      res.setHeader('Cache-Control', 'no-store')
      sendResult(res, result, (response, outcome) =>
        sendJson(response, toOperatorPasswordResetDto(outcome)),
      )
    }),
  )

  /**
   * Switches an account off, ending every session it has. An operator's account is not switched off
   * from here, another's or its own (`403 account.operatorProtected`). Idempotent: `204` also for
   * an account already off, and one set of lines only.
   */
  router.post(
    '/accounts/:userId/disable',
    requireStepUp(deps),
    asyncHandler(async (req, res) => {
      const operator = userOf(req).userId
      const params = accountIdParams.parse(req.params)

      const result = await usecases.disableAccount({
        userId: asUserId(params.userId),
        actor: { kind: 'operator', userId: operator },
      })

      sendResultNoContent(res, result)
    }),
  )

  /** Switches an account back on. The sessions it had stay ended. Idempotent. */
  router.post(
    '/accounts/:userId/enable',
    requireStepUp(deps),
    asyncHandler(async (req, res) => {
      const operator = userOf(req).userId
      const params = accountIdParams.parse(req.params)

      const result = await usecases.enableAccount({
        userId: asUserId(params.userId),
        actor: { kind: 'operator', userId: operator },
      })

      sendResultNoContent(res, result)
    }),
  )

  /**
   * Deletes an account, for a person's erasure request (GDPR). Refused for an operator (`403
   * account.operatorProtected`), for an account that owns an event (`409 account.holdsEvents`)
   * and for one that wrote media (`409 account.holdsMedia`). The one irreversible route of the
   * operator's API, which is why it is last and why it asks for a step-up like every write.
   */
  router.delete(
    '/accounts/:userId',
    requireStepUp(deps),
    asyncHandler(async (req, res) => {
      const operator = userOf(req).userId
      const params = accountIdParams.parse(req.params)

      const result = await usecases.deleteAccount({
        userId: asUserId(params.userId),
        actor: { kind: 'operator', userId: operator },
      })

      sendResultNoContent(res, result)
    }),
  )

  /**
   * Approves a confirmed signup request (spec 31): opens the client and invites its owner, as `POST
   * /api/site/clients` does, and answers the same body. `409 signup.notPending` when another decision
   * got there first, `404 signup.notFound` for an id nobody holds.
   */
  router.post(
    '/signups/:signupId/approve',
    requireStepUp(deps),
    inviteLimiter,
    asyncHandler(async (req, res) => {
      const operator = userOf(req).userId
      const params = signupIdParams.parse(req.params)
      const body = approveSignupBody.parse(req.body)

      const result = await usecases.approveSignup({
        id: params.signupId,
        operator,
        ...(body.ceilings === undefined ? {} : { ceilings: ceilingsPatchOf(body.ceilings) }),
      })

      res.setHeader('Cache-Control', 'no-store')
      sendResult(res, result, (response, provisioned) =>
        sendJson(response, toProvisionedClientDto(provisioned), 201),
      )
    }),
  )

  /** Refuses a confirmed request, with no reason; `notify` sends the person a neutral mail. */
  router.post(
    '/signups/:signupId/refuse',
    requireStepUp(deps),
    asyncHandler(async (req, res) => {
      const operator = userOf(req).userId
      const params = signupIdParams.parse(req.params)
      const body = refuseSignupBody.parse(req.body)

      const result = await usecases.refuseSignup({
        id: params.signupId,
        operator,
        notify: body.notify,
      })

      sendResultNoContent(res, result)
    }),
  )

  /**
   * Writes an announcement to the hosts (spec 32, A8): subject, text and an optional https link, **the operator's own words,
   * untranslated**. It answers `201` with the announcement's id and how many accounts it is owed to; the mails go out by
   * batches within the day's budget, from the retention sweep, and a restart resumes them. `409 hostAnnouncement.mailerRequired`
   * on a box that cannot mail, `409 hostAnnouncement.noRecipients` when nobody would receive it.
   */
  router.post(
    '/announcements',
    requireStepUp(deps),
    asyncHandler(async (req, res) => {
      const body = hostAnnouncementBody.parse(req.body)

      const result = await usecases.sendHostAnnouncement({
        subject: body.subject,
        text: body.text,
        ...(body.link === undefined ? {} : { link: body.link }),
        operatorId: userOf(req).userId,
      })

      sendResult(res, result, (response, sent) =>
        sendJson(response, toSiteAnnouncementSentDto(sent), 202),
      )
    }),
  )

  /**
   * What the operator decided about a feedback: `new`, `published` (only if its author agreed to a publication, else
   * `409 feedback.notPublishable`) or `set_aside`. A trace cannot be changed (`409 feedback.withdrawn`). One audit
   * line, with no text.
   */
  router.patch(
    '/feedback/:feedbackId',
    requireStepUp(deps),
    feedbackAvailable,
    asyncHandler(async (req, res) => {
      const params = feedbackIdParams.parse(req.params)
      const body: SiteFeedbackStatusPatch = feedbackStatusBody.parse(req.body)

      const result = await usecases.setSiteFeedbackStatus({
        id: params.feedbackId,
        status: body.status,
        operatorId: userOf(req).userId,
      })

      sendResult(res, result, (response, row) => sendJson(response, toSiteFeedbackDto(row)))
    }),
  )

  /** Removes the trace of a published feedback once it is off the site (`409 feedback.notWithdrawn` for anything else). */
  router.delete(
    '/feedback/:feedbackId',
    requireStepUp(deps),
    feedbackAvailable,
    asyncHandler(async (req, res) => {
      const params = feedbackIdParams.parse(req.params)

      const result = await usecases.deleteSiteFeedback({ id: params.feedbackId })

      sendResultNoContent(res, result)
    }),
  )

  return router
}
