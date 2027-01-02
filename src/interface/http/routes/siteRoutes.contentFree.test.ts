import type request from 'supertest'
import { describe, expect, it } from 'vitest'
import { AUDIT_ACTIONS } from '../../../domain/audit/auditAction'
import { AUDIT_ACTOR_KINDS } from '../../../domain/audit/auditActor'
import { AUDIT_SUBJECT_TYPES } from '../../../domain/audit/auditSubjectType'
import { SIGNUP_ORIGIN_BUCKETS } from '../../../domain/signups/signupOrigin'
import { SIGNUP_STATUSES } from '../../../domain/signups/signupRequest'
import { CLIENT_LOCALES } from '../../../domain/clients/clientLocale'
import { CLIENT_ROLES } from '../../../domain/clients/clientRole'
import { EVENT_STATUSES } from '../../../domain/events/eventStatus'
import { SITE_ROLES } from '../../../domain/users/siteRole'
import {
  AT,
  aClient,
  aGuest,
  aMission,
  aGuestbookEntry,
  aPhoto,
  aUser,
  atPlus,
} from '../../../application/testing/builders'
import { aFeedback } from '../../../application/testing/contracts/hostFeedbackRepositoryContract'
import { asEventId, asUserId } from '../../../domain/shared/ids'
import { aLiveLoad } from '../../../application/testing/fakeServerMonitor'
import { CSRF_HEADER } from '../middleware/csrf'
import { mountedRoutes } from '../testing/routeTable'
import { anonymousCaller, type Caller } from '../testing/signIn'
import { GUEST_SIZE_BUCKETS, PHOTO_SIZE_BUCKETS } from '../../../domain/site/instanceStats'
import { ACTIVATION_PERIODS } from '../../../domain/site/activationFunnel'
import { DIAGNOSTIC_CHECKS, DIAGNOSTIC_STATES } from '../../../domain/site/diagnostic'
import { SERVER_HEALTH_STATES } from '../../../domain/site/serverHealth'
import { ADDRESS, CONTENT, ID, NEWCOMER, aBox } from '../testing/siteBox'
import { HARNESS_APP_VERSION, PUBLIC_URL, type SiteHarness } from '../testing/siteHarness'
import { seedSignup } from '../testing/siteSignups'

/**
 * Ring 4. **No response of any `/api/site` route carries a photograph, a caption, a guest's name,
 * an event's name or any other content** (roadmap §10.4 and §10.6; docs/SECURITY.md §18).
 *
 * `SiteOverview` is content-free by construction and `siteOverviewContract` proves the read model
 * is, against the fake and against SQLite. That is one layer, and this is the one over it: **a
 * route written tomorrow that reads `EventRepository` instead of `SiteOverview`, or a presenter
 * that spreads a row, is a leak the read model's tests cannot see.** So the world below is planted
 * with a distinctive string in every place content is kept, **every route the server mounts under
 * `/api/site` is called**, and everything that comes back, at every depth and in two independent
 * ways, is swept:
 *
 * 1. **by value** — no plant appears anywhere in any answer, whatever key it comes under;
 * 2. **by shape** — every string in every answer is an id, an instant, a member of a closed set
 *    (a status, a role, an action, a delivery), the code or sentence of an error, one of the
 *    labels the operator is allowed to read (a client's name, its signup occasion, an account's address), the
 *    operator's own reason, or — only where no mail went out — the link the operator is to pass
 *    on; and every key is a key the contract declares.
 *
 * The first alone would miss a leak that was transformed (lower-cased, truncated); the second
 * alone would pass a plant that happened to look like an id. Together they leave a leak nowhere
 * to hide but one of the labels, which the label list pins.
 *
 * It also holds the other half of R2: **where a mailer delivers, no answer of any route carries a
 * token or a link**, which is asserted with the tokens the mailer was actually handed.
 */

const PLANT = {
  guestName: 'Zéphyrine Kowalczyk-Plant',
  caption: 'Légende secrète du mariage 7QZ2KM',
  prompt: 'Photographiez le gâteau de ZT4W9P',
  accountName: 'Camille Dupont-Plantée',
  passwordHash: 'hash:mot-de-passe-planté-8H2K5R',
  contactEmail: 'contact-secret@plantee.example',
  photoId: 'photo-plant-9Q4X7Z',
  guestId: 'guest-plant-3M8V2C',
} as const

/** Everything a client, a guest or a host typed or stored, and no operator route may say. */
const ALL_PLANTS: readonly string[] = [
  ...Object.values(PLANT),
  CONTENT.eventName,
  CONTENT.slug,
  CONTENT.joinCode,
  CONTENT.otherEventName,
  CONTENT.otherSlug,
  CONTENT.otherJoinCode,
]

/** The version of the terms the planted account accepted: shown to the operator as a label. */
const TERMS_VERSION = '2026-11'

const plant = async (site: SiteHarness): Promise<void> => {
  // The planted event has its wall open on two screens: the server monitor names its client, not the event.
  site.serverMonitor.load.load = aLiveLoad({
    streams: {
      open: 3,
      wallScreens: 2,
      walls: [{ eventId: asEventId(ID.eventK), screens: 2 }],
    },
  })
  // Two feedback rows, one to decide on and one trace to clear (spec 43): what a host chose to tell the operator.
  await site.repos.hostFeedback.insert(
    aFeedback({ id: 'feedback-new', userId: asUserId(ID.owner) }),
  )
  await site.repos.hostFeedback.insert(
    aFeedback({
      id: 'feedback-trace',
      userId: null,
      status: 'withdrawn',
      text: '',
      publish: false,
    }),
  )
  await site.world.addGuest(
    aGuest({ id: PLANT.guestId, eventId: ID.eventK, displayName: PLANT.guestName }),
  )
  await site.world.addMission(
    aMission({ id: 'mission-plant', eventId: ID.eventK, prompt: PLANT.prompt }),
  )
  await site.world.addPhoto(
    aPhoto({
      id: PLANT.photoId,
      eventId: ID.eventK,
      status: 'published',
      caption: PLANT.caption,
      author: { kind: 'guest', id: PLANT.guestId },
      byteSize: 4_096,
    }),
  )
  // An invitation, a reaction and a language counter on the planted event: the new route reads all three.
  site.db
    .prepare(
      `INSERT INTO guest_invites (event_id, token, title, message, language, updated_at)
       VALUES (?, ?, ?, ?, 'fr', ?)`,
    )
    .run(ID.eventK, 'invite-token-plant', PLANT.caption, PLANT.prompt, AT.toISOString())
  site.db
    .prepare(
      `INSERT INTO reactions (id, event_id, photo_id, guest_id, kind, created_at) VALUES (?, ?, ?, ?, 'love', ?)`,
    )
    .run('reaction-plant', ID.eventK, PLANT.photoId, PLANT.guestId, AT.toISOString())
  site.db
    .prepare(
      `INSERT INTO event_stats_counters (event_id, metric, day, value) VALUES (?, 'guestLocale:fr', '2026-12-17', 3)`,
    )
    .run(ID.eventK)
  await site.world.addAccount(
    aUser({
      id: '77777777-7777-4777-8777-777777777777',
      email: 'photographe@example.test',
      displayName: PLANT.accountName,
      passwordHash: PLANT.passwordHash,
      // The third label: a version of the operator's own terms, which an account has accepted.
      termsAcceptance: { version: TERMS_VERSION, at: atPlus(20) },
    }),
  )
  await site.world.addClient(
    // A client's contact address is personal data of its own, kept beside its name.
    aClient({
      id: '88888888-8888-4888-8888-888888888888',
      name: 'Studio Contact',
      contactEmail: PLANT.contactEmail,
      createdAt: atPlus(10),
    }),
  )
  // Two confirmed signup requests: what a stranger typed is a fourth label an operator reads (spec 31).
  await seedSignup(site, {
    id: SIGNUP_ONE,
    email: 'inscrit-un@example.test',
    clientName: 'Espace Un',
    note: 'un mariage',
    eventDate: '2027-06-12',
  })
  await seedSignup(site, {
    id: SIGNUP_TWO,
    email: 'inscrit-deux@example.test',
    clientName: 'Espace Deux',
  })
}

const SIGNUP_ONE = '55555555-5555-4555-8555-555555555551'
const SIGNUP_TWO = '55555555-5555-4555-8555-555555555552'

interface Call {
  readonly name: string
  readonly method: 'get' | 'post' | 'put' | 'patch' | 'delete'
  readonly path: string
  readonly body?: object
}

/** A photograph with an id the route accepts, planted by `run` for the takedown calls to name. */
const TAKEDOWN_PHOTO = '99999999-9999-4999-8999-999999999999'

const REASON = 'Capacité du disque revue à la baisse'

/**
 * **One call for every route the namespace mounts**, in an order in which each can succeed. The
 * test below asserts the table names every mounted route, so a new one is not covered until it
 * is written here, and it is then swept against the planted world like the rest.
 */
const CALLS: readonly Call[] = [
  { name: 'get /api/site/client-defaults', method: 'get', path: '/api/site/client-defaults' },
  { name: 'get /api/site/clients', method: 'get', path: '/api/site/clients?limit=200' },
  {
    name: 'get /api/site/clients/:clientId/events',
    method: 'get',
    path: `/api/site/clients/${ID.clientK}/events`,
  },
  {
    name: 'get /api/site/clients/:clientId/stats',
    method: 'get',
    path: `/api/site/clients/${ID.clientK}/stats`,
  },
  { name: 'get /api/site/accounts', method: 'get', path: '/api/site/accounts?limit=200' },
  { name: 'get /api/site/activation', method: 'get', path: '/api/site/activation?period=all' },
  { name: 'get /api/site/stats', method: 'get', path: '/api/site/stats?period=all' },
  { name: 'get /api/site/diagnostic', method: 'get', path: '/api/site/diagnostic' },
  { name: 'get /api/site/server', method: 'get', path: '/api/site/server' },
  {
    name: 'post /api/site/clients',
    method: 'post',
    path: '/api/site/clients',
    body: { clientName: 'Atelier Lumière', ownerEmail: NEWCOMER },
  },
  {
    name: 'patch /api/site/clients/:clientId',
    method: 'patch',
    path: `/api/site/clients/${ID.clientK}`,
    body: { name: 'Camille et Sacha, mariés' },
  },
  {
    name: 'put /api/site/clients/:clientId/ceilings',
    method: 'put',
    path: `/api/site/clients/${ID.clientK}/ceilings`,
    body: { ceilings: { maxEvents: 3, periodStartedAt: AT.toISOString() }, reason: REASON },
  },
  {
    name: 'get /api/site/events/lookup',
    method: 'get',
    path: `/api/site/events/lookup?q=${encodeURIComponent(CONTENT.slug)}`,
  },
  {
    name: 'get /api/site/events/lookup',
    method: 'get',
    path: `/api/site/events/lookup?q=${CONTENT.joinCode}`,
  },
  {
    name: 'get /api/site/events/lookup',
    method: 'get',
    path: `/api/site/events/lookup?q=${encodeURIComponent(CONTENT.eventName)}`,
  },
  { name: 'get /api/site/events/:eventId', method: 'get', path: `/api/site/events/${ID.eventK}` },
  {
    name: 'get /api/site/photos/:photoId',
    method: 'get',
    path: `/api/site/photos/${TAKEDOWN_PHOTO}`,
  },
  ...(['take-down', 'restore'] as const).map((verb): Call => ({
    name: `post /api/site/photos/:photoId/${verb}`,
    method: 'post',
    path: `/api/site/photos/${TAKEDOWN_PHOTO}/${verb}`,
    body: { reason: REASON },
  })),
  {
    name: 'get /api/site/guestbook-entries/:entryId',
    method: 'get',
    path: `/api/site/guestbook-entries/${TAKEDOWN_PHOTO}`,
  },
  ...(['take-down', 'restore'] as const).map((verb): Call => ({
    name: `post /api/site/guestbook-entries/:entryId/${verb}`,
    method: 'post',
    path: `/api/site/guestbook-entries/${TAKEDOWN_PHOTO}/${verb}`,
    body: { reason: REASON },
  })),
  ...(['take-down', 'restore', 'purge-hold', 'purge-release'] as const).map((verb): Call => ({
    name: `post /api/site/events/:eventId/${verb}`,
    method: 'post',
    path: `/api/site/events/${ID.eventK}/${verb}`,
    body: { reason: REASON },
  })),
  {
    name: 'post /api/site/clients/:clientId/invitations',
    method: 'post',
    path: `/api/site/clients/${ID.clientK}/invitations`,
    body: { email: 'collegue@example.test', role: 'member' },
  },
  {
    name: 'post /api/site/clients/:clientId/invitations',
    method: 'post',
    path: `/api/site/clients/${ID.clientEmpty}/invitations`,
    body: { email: 'premier@example.test', role: 'owner' },
  },
  {
    name: 'post /api/site/accounts/:userId/password-reset',
    method: 'post',
    path: `/api/site/accounts/${ID.member}/password-reset`,
    body: {},
  },
  {
    name: 'post /api/site/clients/:clientId/suspend',
    method: 'post',
    path: `/api/site/clients/${ID.clientL}/suspend`,
  },
  {
    name: 'post /api/site/clients/:clientId/resume',
    method: 'post',
    path: `/api/site/clients/${ID.clientL}/resume`,
  },
  {
    name: 'post /api/site/clients/:clientId/offboard',
    method: 'post',
    path: `/api/site/clients/${ID.clientL}/offboard`,
    body: { graceDays: 30 },
  },
  { name: 'get /api/site/announcements', method: 'get', path: '/api/site/announcements' },
  { name: 'get /api/site/feedback', method: 'get', path: '/api/site/feedback' },
  {
    name: 'patch /api/site/feedback/:feedbackId',
    method: 'patch',
    path: '/api/site/feedback/feedback-new',
    body: { status: 'set_aside' },
  },
  {
    name: 'delete /api/site/feedback/:feedbackId',
    method: 'delete',
    path: '/api/site/feedback/feedback-trace',
  },
  {
    name: 'post /api/site/announcements',
    method: 'post',
    path: '/api/site/announcements',
    body: { subject: 'Nouvelles conditions', text: 'Elles changent.' },
  },
  {
    name: 'post /api/site/accounts/:userId/disable',
    method: 'post',
    path: `/api/site/accounts/${ID.member}/disable`,
  },
  {
    name: 'post /api/site/accounts/:userId/enable',
    method: 'post',
    path: `/api/site/accounts/${ID.member}/enable`,
  },
  {
    name: 'delete /api/site/accounts/:userId',
    method: 'delete',
    path: `/api/site/accounts/${ID.member}`,
  },
  { name: 'get /api/site/signups', method: 'get', path: '/api/site/signups?limit=1' },
  { name: 'get /api/site/signups', method: 'get', path: '/api/site/signups' },
  { name: 'get /api/site/signups/origins', method: 'get', path: '/api/site/signups/origins' },
  { name: 'get /api/site/signups/pages', method: 'get', path: '/api/site/signups/pages' },
  {
    name: 'post /api/site/signups/:signupId/approve',
    method: 'post',
    path: `/api/site/signups/${SIGNUP_ONE}/approve`,
  },
  {
    name: 'post /api/site/signups/:signupId/refuse',
    method: 'post',
    path: `/api/site/signups/${SIGNUP_TWO}/refuse`,
    body: { notify: true },
  },
  { name: 'get /api/site/signups', method: 'get', path: '/api/site/signups?status=approved' },
  { name: 'get /api/site/signups', method: 'get', path: '/api/site/signups?status=refused' },
  // The empty client, erased last of the writes, so every call above still finds what it names.
  {
    name: 'post /api/site/clients/:clientId/erase',
    method: 'post',
    path: `/api/site/clients/${ID.clientEmpty}/erase`,
    body: { notifyHost: false },
  },
  // The log last, so it holds what every call above wrote.
  { name: 'get /api/site/audit', method: 'get', path: '/api/site/audit?limit=200' },
  {
    name: 'get /api/site/audit',
    method: 'get',
    path: `/api/site/audit?limit=200&clientId=${ID.clientK}`,
  },
]

/** The refusals each route can answer, because an error body is a response too. */
const REFUSED: readonly Call[] = [
  { name: 'get /api/site/signups', method: 'get', path: '/api/site/signups?status=expired' },
  { name: 'get /api/site/signups', method: 'get', path: '/api/site/signups?before=pas-un-curseur' },
  {
    name: 'post /api/site/signups/:signupId/approve',
    method: 'post',
    path: '/api/site/signups/99999999-9999-4999-8999-999999999999/approve',
  },
  {
    name: 'post /api/site/signups/:signupId/refuse',
    method: 'post',
    path: `/api/site/signups/${SIGNUP_ONE}/refuse`,
    body: { notify: 'oui' },
  },
  { name: 'get /api/site/clients', method: 'get', path: '/api/site/clients?limit=0' },
  {
    name: 'get /api/site/clients/:clientId/events',
    method: 'get',
    path: '/api/site/clients/99999999-9999-4999-8999-999999999999/events',
  },
  {
    name: 'get /api/site/clients/:clientId/stats',
    method: 'get',
    path: '/api/site/clients/99999999-9999-4999-8999-999999999999/stats',
  },
  { name: 'get /api/site/accounts', method: 'get', path: '/api/site/accounts?after=oui' },
  { name: 'get /api/site/audit', method: 'get', path: '/api/site/audit?actor=operateur' },
  {
    name: 'post /api/site/clients',
    method: 'post',
    path: '/api/site/clients',
    body: { clientName: 'Atelier', ownerEmail: 'pas-une-adresse' },
  },
  {
    name: 'patch /api/site/clients/:clientId',
    method: 'patch',
    path: `/api/site/clients/${ID.clientK}`,
    body: { name: '' },
  },
  {
    name: 'put /api/site/clients/:clientId/ceilings',
    method: 'put',
    path: `/api/site/clients/${ID.clientK}/ceilings`,
    body: { ceilings: { maxEvents: 0 }, reason: 'Essai avec écrire à jaime@exemple.test' },
  },
  {
    name: 'post /api/site/clients/:clientId/invitations',
    method: 'post',
    path: '/api/site/clients/99999999-9999-4999-8999-999999999999/invitations',
    body: { email: NEWCOMER, role: 'member' },
  },
  {
    name: 'post /api/site/accounts/:userId/password-reset',
    method: 'post',
    path: '/api/site/accounts/99999999-9999-4999-8999-999999999999/password-reset',
    body: {},
  },
  {
    name: 'post /api/site/clients/:clientId/suspend',
    method: 'post',
    path: '/api/site/clients/99999999-9999-4999-8999-999999999999/suspend',
  },
  {
    name: 'post /api/site/clients/:clientId/resume',
    method: 'post',
    path: '/api/site/clients/99999999-9999-4999-8999-999999999999/resume',
  },
  {
    name: 'post /api/site/clients/:clientId/offboard',
    method: 'post',
    path: '/api/site/clients/99999999-9999-4999-8999-999999999999/offboard',
    body: { graceDays: 30 },
  },
  {
    name: 'post /api/site/accounts/:userId/disable',
    method: 'post',
    path: '/api/site/accounts/99999999-9999-4999-8999-999999999999/disable',
  },
  {
    name: 'post /api/site/accounts/:userId/enable',
    method: 'post',
    path: '/api/site/accounts/99999999-9999-4999-8999-999999999999/enable',
  },
  {
    name: 'delete /api/site/accounts/:userId',
    method: 'delete',
    path: '/api/site/accounts/99999999-9999-4999-8999-999999999999',
  },
  {
    name: 'post /api/site/clients/:clientId/erase',
    method: 'post',
    path: '/api/site/clients/99999999-9999-4999-8999-999999999999/erase',
  },
]

const send = (caller: Caller, call: Call): request.Test => {
  switch (call.method) {
    case 'get':
      return caller.agent.get(call.path)
    case 'post':
      return caller.agent
        .post(call.path)
        .set(CSRF_HEADER, caller.csrf)
        .send(call.body ?? {})
    case 'put':
      return caller.agent
        .put(call.path)
        .set(CSRF_HEADER, caller.csrf)
        .send(call.body ?? {})
    case 'patch':
      return caller.agent
        .patch(call.path)
        .set(CSRF_HEADER, caller.csrf)
        .send(call.body ?? {})
    case 'delete':
      return caller.agent
        .delete(call.path)
        .set(CSRF_HEADER, caller.csrf)
        .send(call.body ?? {})
  }
}

// ------------------------------------------------------------------ the two sweeps --

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/
/** `client.notFound`, `request.invalid`: a stable code, never a sentence a person typed. */
const CODE = /^[A-Za-z]+(?:\.[A-Za-z]+)+$/
/** `notFound: client.notFound`: the developer's message, which is the kind and the code. */
const MESSAGE = /^[A-Za-z]+: [A-Za-z]+(?:\.[A-Za-z]+)+$/
/** An opaque list cursor (`encodeSignupCursor`): base64url, never a word a person typed. */
const CURSOR = /^[A-Za-z0-9_-]{40,}$/
const LINK = new RegExp(`^${PUBLIC_URL}/(?:invite|password/reset)/[A-Za-z0-9_-]{20,}$`)

/**
 * The only free text an operator may read of the box: a client's name, an account's address and the
 * version of the terms an account accepted. A fourth is a decision in a diff to this list, as it is in
 * `siteOverviewRows.test.ts`.
 */
const LABELS = new Set([
  TERMS_VERSION,
  // The two the server monitor declares (spec 44): what runs, written by the build and the runtime.
  HARNESS_APP_VERSION,
  'v22.11.0',
  'Camille et Sacha',
  'Camille et Sacha, mariés',
  'Fondation Bleue',
  'Client neuf',
  'Studio Contact',
  'Atelier Lumière',
  ...Object.values(ADDRESS),
  NEWCOMER,
  'photographe@example.test',
  'collegue@example.test',
  'premier@example.test',
  // What a stranger typed into the signup form and an operator reads to decide (spec 31).
  'inscrit-un@example.test',
  'inscrit-deux@example.test',
  'Espace Un',
  'Espace Deux',
  'un mariage',
  '2027-06-12',
  'fr',
])

const CLOSED_SET = new Set<string>([
  ...EVENT_STATUSES,
  ...CLIENT_ROLES,
  ...SITE_ROLES,
  ...AUDIT_ACTOR_KINDS,
  ...AUDIT_SUBJECT_TYPES,
  ...SIGNUP_STATUSES,
  // The buckets of the origin counters: three constant strings and `direct`.
  ...SIGNUP_ORIGIN_BUCKETS,
  ...Object.keys(AUDIT_ACTIONS),
  'mail',
  'link',
  'pendingApproval',
  ...ACTIVATION_PERIODS,
  ...DIAGNOSTIC_CHECKS,
  ...SERVER_HEALTH_STATES,
  ...DIAGNOSTIC_STATES,
  // The language of an invitation: one of the seven (spec 44, track C).
  ...CLIENT_LOCALES,
  // The histogram buckets and the direction of a change (spec 44): closed words.
  ...PHOTO_SIZE_BUCKETS,
  ...GUEST_SIZE_BUCKETS,
  'up',
  'down',
  'same',
])

/** What every key of every answer may be called. */
const KEYS = new Set([
  // The origin counters: numbers per bucket, nothing that identifies a request.
  'origins',
  'pages',
  'page',
  'origin',
  'last30',
  'allTime',
  'requested',
  'opened',
  // The server monitor's answer (spec 44, section 3): counts, instants, flags and closed words.
  'health',
  'identity',
  'appVersion',
  'nodeVersion',
  'appStartedAt',
  'machineUptimeSeconds',
  'cores',
  'disk',
  'media',
  'database',
  'freeBytes',
  'totalBytes',
  'sameDiskAsMedia',
  'memory',
  'appBytes',
  'appLimitBytes',
  'heapBytes',
  'rssBytes',
  'machineTotalBytes',
  'machineFreeBytes',
  'cpu',
  'load1x100',
  'load5x100',
  'load15x100',
  'loop',
  'p99Ms',
  'maxMs',
  'fileBytes',
  'walBytes',
  'temp',
  'usedBytes',
  'http',
  'serverErrors24h',
  'lastServerErrorAt',
  'medianMs',
  'p95Ms',
  'signupReserve',
  'requiredBytes',
  'allows',
  'now',
  'uploads',
  'photosInFlight',
  'photosMax',
  'clipsInFlight',
  'clipsMax',
  'photoProcessing',
  'running',
  'limit',
  'waiting',
  'clips',
  'converting',
  'queued',
  'averageSeconds',
  'failed24h',
  'streams',
  'open',
  'wallScreens',
  // The open walls event by event: ids, the client's name (a label above), a date and a count.
  'walls',
  'screens',
  'liveEvents',
  'services',
  'mailsToday',
  'mailDailyCap',
  'pushSubscriptions',
  'telegramGroups',
  'telegramLate',
  'history',
  'at',
  'memoryBytes',
  'loopP99Ms',
  'diskTrend',
  'days',
  'growthBytesPerDay',
  'daysToFull',
  'published',
  'setAside',
  'items',
  'next',
  'id',
  'name',
  // The occasion of the signup request that opened a client: its value is the signup's own label below.
  'signupNote',
  'createdAt',
  'suspendedAt',
  'takenDownAt',
  'purgeHeldAt',
  'eventId',
  'purgeAfter',
  'ceilings',
  'eventsCreatedInPeriod',
  'usage',
  'eventCount',
  'liveEventCount',
  'memberCount',
  'usedBytes',
  'lastPhotoAt',
  'maxEvents',
  'maxTotalBytes',
  'maxEventQuotaBytes',
  'maxRetentionDays',
  'clipsAllowed',
  'booksAllowed',
  'channelsAllowed',
  'liveAllowed',
  'maxLiveDays',
  'maxEventsPerPeriod',
  'periodStartedAt',
  'status',
  'startsAt',
  'openedAt',
  'closedAt',
  'quotaBytes',
  'photoCount',
  'email',
  'siteRole',
  'lastLoginAt',
  'disabledAt',
  'mustChangePassword',
  'ownedEventCount',
  'termsVersion',
  'termsAcceptedAt',
  'clients',
  'clientId',
  'role',
  'seq',
  'at',
  'action',
  'actor',
  'kind',
  'userId',
  'label',
  'subject',
  'type',
  'details',
  'before',
  'after',
  'reason',
  'pendingApproval',
  'linkShown',
  'graceDays',
  'closed',
  'archived',
  // `client.erased`: how many events went, a number.
  'events',
  'invitation',
  'delivery',
  'expiresAt',
  'link',
  'approvalId',
  'error',
  'code',
  'message',
  'requestId',
  'fields',
  'required',
  'max',
  'clientName',
  'note',
  'eventDate',
  'locale',
  'confirmedAt',
  'decidedAt',
  'existingAccount',
  'pendingCount',
  'notified',
  // The size of the audience of an announcement (spec 32, A8): a number.
  'recipients',
  // The activation funnel: counts and a period (docs/API.md section 1).
  'period',
  'since',
  'asOf',
  'finishedMinPhotos',
  'accounts',
  'created',
  'withEvent',
  'withGuestPhoto',
  'finished',
  // The diagnostic: a list of closed ids and states (docs/API.md section 1).
  'checks',
  'state',
  'shared',
  // One client's figures (spec 44, track C): counts, one closed language code, a rhythm of counts.
  'totals',
  'photos',
  'hostPhotos',
  'hostClips',
  'clips',
  'clipDurationMs',
  'guests',
  'telegramGuests',
  'senders',
  'reactions',
  'guestLocales',
  'fr',
  'en',
  'de',
  'es',
  'it',
  'nl',
  'pt',
  'peakPerMinute',
  'invitationLanguage',
  'rhythmStart',
  'rhythm',
  // How far an announcement has gone, and how many accounts it is owed to in all: numbers.
  'owed',
  // The instance statistics (spec 44): counts, sizes, instants, the seven languages, the five reactions and the
  // closed buckets; none is free text (`SITE_STATS_SHAPE` has no `label`).
  'accountsSeen',
  'activeShareLinks',
  'activity',
  'albums',
  'announcements',
  'app',
  'approved',
  'approving',
  'archiveDownloads',
  'auto',
  'average100',
  'averageClipBytes',
  'averagePhotoBytes',
  'averageRating10',
  'booksReady',
  'booksRequested',
  'bucket',
  'busy',
  'bytesReceived',
  'changes',
  'channel',
  'cheers',
  'clap',
  'clientsCreated',
  'clientsSuspended',
  'clipSeconds',
  'clips',
  'daily',
  'de',
  'en',
  'es',
  'evenings',
  'eventsCreated',
  'eventsHeld',
  'eventsLive',
  'eventsWithWords',
  'expired',
  'fate',
  'feedbackNew',
  'fr',
  'guestbookVoices',
  'guestbookWords',
  'guests',
  'guestsArrived',
  'guestsChannel',
  'heatmap',
  'hidden',
  'highlighted',
  'host',
  'hosts',
  'hour',
  'households',
  'invitations',
  'invitationsOpen',
  'it',
  'languages',
  'laugh',
  'linkOpens',
  'load',
  'love',
  'manual',
  'medianPhotosPerEvent',
  'missionPhotos',
  'moderation',
  'nl',
  'of',
  'origin',
  'peakAt',
  'peakPerMinute',
  'pending',
  'photos',
  'promisedBytes',
  'pt',
  'purgeHeld',
  'quotaReached',
  'ratings',
  'reactions',
  'reactionsByKind',
  'reelsReady',
  'refused',
  'rejected',
  'remoteEvents',
  'rsvpNo',
  'rsvpYes',
  'senders',
  'signups',
  'sizes',
  'smallEvenings',
  'takenDown',
  'tooLarge',
  'unconfirmed',
  'weekday',
  'withMissions',
  'withSecondFactor',
  'withoutMissions',
  'wow',
])

const walk = (value: unknown, visit: (kind: 'key' | 'string', text: string) => void): void => {
  if (typeof value === 'string') visit('string', value)
  else if (Array.isArray(value)) for (const item of value) walk(item, visit)
  else if (typeof value === 'object' && value !== null) {
    for (const [key, nested] of Object.entries(value)) {
      visit('key', key)
      walk(nested, visit)
    }
  }
}

const sweepByValue = (answer: string): string[] =>
  ALL_PLANTS.filter(
    (text) => answer.includes(text) || answer.toLowerCase().includes(text.toLowerCase()),
  )

/**
 * What an error says besides its code: numbers, and the **names** of the fields a request got
 * wrong (`fields: 'limit'`) or the role it lacked (`required: 'operator'`). A name is the
 * request's own key, never something the box stored, and is held to the shape of an identifier.
 */
const IDENTIFIER = /^(?:[A-Za-z][A-Za-z0-9_.,]{0,63})?$/

/** The routes that answer with a host's own feedback: their text, their signature, and the names of their client and event. */
const HOSTS_OWN_WORDS: ReadonlySet<string> = new Set([
  'get /api/site/feedback',
  'patch /api/site/feedback/:feedbackId',
])

const sweepByShape = (body: unknown, typed: readonly string[]): string[] => {
  const unknown: string[] = []
  const details =
    typeof body === 'object' && body !== null && 'error' in body
      ? (body as { error?: { details?: unknown } }).error?.details
      : undefined
  const detailEntries: [string, unknown][] =
    typeof details === 'object' && details !== null ? Object.entries(details) : []
  for (const [key, value] of detailEntries) {
    if (typeof value === 'string' && !IDENTIFIER.test(value)) unknown.push(`detail ${key}`)
  }
  walk(body, (kind, text) => {
    if (kind === 'key') {
      if (!KEYS.has(text)) unknown.push(`key ${text}`)
      return
    }
    const declared =
      (detailEntries.some(([, value]) => value === text) && IDENTIFIER.test(text)) ||
      GUID.test(text) ||
      INSTANT.test(text) ||
      CODE.test(text) ||
      MESSAGE.test(text) ||
      LINK.test(text) ||
      CURSOR.test(text) ||
      LABELS.has(text) ||
      CLOSED_SET.has(text) ||
      typed.includes(text)
    if (!declared) unknown.push(`string ${text}`)
  })
  return unknown
}

describe.each(['delivers', 'none'] as const)(
  'the operator’s answers, on a box whose mail %s',
  (mail) => {
    const run = async () => {
      const { site } = await aBox({ mail })
      await plant(site)
      await site.world.addPhoto(
        aPhoto({ id: TAKEDOWN_PHOTO, eventId: ID.eventK, author: { kind: 'host', id: ID.owner } }),
      )
      await site.repos.guestbook.admit(
        aGuestbookEntry({ id: TAKEDOWN_PHOTO, eventId: ID.eventK, guestId: PLANT.guestId }),
      )
      const operator = await site.signInAsOperator()
      const answers: { call: Call; status: number; text: string; body: unknown }[] = []
      for (const call of [...CALLS, ...REFUSED]) {
        const response = await send(operator, call)
        answers.push({ call, status: response.status, text: response.text, body: response.body })
      }
      return { site, operator, answers }
    }

    it('has planted every plant in the storage it sweeps, or the sweep proves nothing', async () => {
      const { site } = await aBox({ mail })
      await plant(site)

      const stored = site.reveal()

      expect(ALL_PLANTS.filter((text) => !stored.includes(text))).toEqual([])
    })

    it('calls every route the namespace mounts, so a new one cannot escape the sweep', async () => {
      const { site } = await aBox({ mail })

      const mounted = mountedRoutes(site.app)
        .filter((route) => route.path.startsWith('/api/site/'))
        .map((route) => `${route.method} ${route.path}`)
      const called = new Set([...CALLS, ...REFUSED].map((call) => call.name))

      expect(mounted.filter((name) => !called.has(name))).toEqual([])
      expect([...called].filter((name) => !mounted.includes(name))).toEqual([])
    })

    it('answers every call as the contract says, so the sweep reads real answers and not a wall of 500s', async () => {
      const { answers } = await run()

      for (const { call, status } of answers.slice(0, CALLS.length)) {
        // A box with no relay refuses an operator's reset by default (R2), which is an answer too.
        const refusedForWantOfARelay =
          mail === 'none' &&
          (call.name.endsWith('/password-reset') || call.name === 'post /api/site/announcements')
        expect(
          refusedForWantOfARelay ? [409] : [200, 201, 202, 204],
          `${call.name} ${call.path}`,
        ).toContain(status)
      }
      for (const { call, status } of answers.slice(CALLS.length)) {
        expect(status, `${call.name} ${call.path}`).toBeGreaterThanOrEqual(400)
        expect(status, `${call.name} ${call.path}`).toBeLessThan(500)
      }
    })

    it('carries no planted content, however it is cased, in the answer of any route, refusals included', async () => {
      const { answers } = await run()

      for (const { call, text } of answers) {
        expect(sweepByValue(text), `${call.name} ${call.path}`).toEqual([])
      }
    })

    it('sweeps a server monitor that really lists the planted event’s open wall', async () => {
      const { answers } = await run()

      const monitor = answers.find(({ call }) => call.name === 'get /api/site/server')
      expect(monitor?.body).toMatchObject({
        now: { walls: [{ eventId: ID.eventK, clientName: 'Camille et Sacha' }] },
      })
    })

    it('shows the version of the terms an account accepted, through the route, as the one label of its kind', async () => {
      const { operator } = await run()

      const accounts = await operator.agent.get('/api/site/accounts?limit=200')
      const versions = accounts.body.items.map(
        (row: { termsVersion: string | null }) => row.termsVersion,
      )

      expect(versions).toContain(TERMS_VERSION)
      expect(versions.filter((version: string | null) => version !== null)).toEqual([TERMS_VERSION])
    })

    it('carries nothing but ids, instants, closed sets, codes, the declared labels, the operator’s reason and a link where none was mailed', async () => {
      const { answers } = await run()

      for (const { call, body } of answers) {
        // The one deliberate exception (spec 43): what a host wrote to the operator themself, of their own accord. It is not
        // what a guest wrote, and the by-value sweep above still holds on it.
        if (HOSTS_OWN_WORDS.has(call.name)) continue
        expect(sweepByShape(body, [REASON]), `${call.name} ${call.path}`).toEqual([])
      }
    })

    it.each([
      ['its slug', CONTENT.slug],
      ['its join code', CONTENT.joinCode],
      ['its exact name', CONTENT.eventName],
    ])(
      'finds exactly the planted event from %s, so the sweep reads a real hit',
      async (_how, query) => {
        const { site } = await aBox({ mail })
        const operator = await site.signInAsOperator()

        const found = await operator.agent.get(
          `/api/site/events/lookup?q=${encodeURIComponent(query)}`,
        )

        expect(found.status).toBe(200)
        expect(found.body.items).toHaveLength(1)
        expect(found.body.items[0].id).toBe(ID.eventK)
        expect(sweepByValue(found.text)).toEqual([])
      },
    )

    it('answers the three takedown reads with no-store, so a shared cache never holds an id for a name', async () => {
      const { site } = await aBox({ mail })
      const operator = await site.signInAsOperator()

      for (const path of [
        `/api/site/events/lookup?q=${CONTENT.joinCode}`,
        `/api/site/events/${ID.eventK}`,
        '/api/site/photos/99999999-9999-4999-8999-999999999999',
      ]) {
        const response = await operator.agent.get(path)

        expect(response.headers['cache-control'], path).toBe('no-store')
      }
    })

    it('shows nothing a guest wrote, however much an event holds: the same listing for an event with a photograph and one with none', async () => {
      const { site } = await aBox({ mail })
      const operator = await site.signInAsOperator()
      const before = await operator.agent.get(`/api/site/clients/${ID.clientK}/events`)
      await plant(site)

      const after = await operator.agent.get(`/api/site/clients/${ID.clientK}/events`)

      expect(after.body.items[0].photoCount).toBe(1)
      expect(after.body.items[0].usedBytes).toBe(4_096)
      expect(Object.keys(after.body.items[0]).sort()).toEqual(
        Object.keys(before.body.items[0]).sort(),
      )
    })

    it('answers the same nothing to a caller who is not the operator: a refusal names no client, event or account', async () => {
      const { site } = await aBox({ mail })
      await plant(site)
      const owner = await site.signIn(ADDRESS.owner)
      const stranger = await anonymousCaller(site.app)

      for (const call of CALLS) {
        for (const caller of [owner, stranger]) {
          const response = await send(caller, call)
          expect([401, 403], call.path).toContain(response.status)
          expect(sweepByValue(response.text), call.path).toEqual([])
          expect(sweepByShape(response.body, []), call.path).toEqual([])
        }
      }
    })

    if (mail === 'delivers') {
      it('carries no token and no link where a mailer delivers, whatever the route: they are in the inbox and nowhere else', async () => {
        const { site, answers } = await run()

        const mails = site.mailer?.sent ?? []
        const tokens = mails.flatMap((mailed) =>
          [...mailed.text.matchAll(/\/(?:invite|password\/reset)\/([A-Za-z0-9_-]{20,})/g)].map(
            (match) => match[1] ?? '',
          ),
        )
        // Four invitations (one of them from a signup approval) and one reset went out, so there is something to look for.
        expect(tokens).toHaveLength(5)
        for (const { call, text } of answers) {
          for (const token of tokens) expect(text, `${call.name} ${call.path}`).not.toContain(token)
          expect(text, `${call.name} ${call.path}`).not.toMatch(/\/invite\/|\/password\/reset\//)
        }
      })
    } else {
      it('hands the operator a link for an invitation only, and for no reset', async () => {
        const { answers } = await run()

        const withLink = answers.filter(({ text }) => /\/invite\/|\/password\/reset\//.test(text))

        expect(withLink.map(({ call }) => call.name)).toEqual([
          'post /api/site/clients',
          'post /api/site/clients/:clientId/invitations',
          'post /api/site/clients/:clientId/invitations',
          'post /api/site/signups/:signupId/approve',
        ])
      })
    }
  },
)
