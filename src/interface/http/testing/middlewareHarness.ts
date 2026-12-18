import { tmpdir } from 'node:os'
import { join } from 'node:path'
import cookieParser from 'cookie-parser'
import express, { type Express, type RequestHandler } from 'express'
import session from 'express-session'
import { FakeClientRepository } from '../../../application/testing/fakeClientRepository'
import { FakeClock } from '../../../application/testing/fakeClock'
import { FakeDiskSpaceChecker } from '../../../application/testing/fakeDiskSpaceChecker'
import { FakeEventRepository } from '../../../application/testing/fakeEventRepository'
import { FakeGuestRepository } from '../../../application/testing/fakeGuestRepository'
import { FakeMembershipRepository } from '../../../application/testing/fakeMembershipRepository'
import { FakeSecondFactorRepository } from '../../../application/testing/fakeSecondFactorRepository'
import { FakePreparationRepository } from '../../../application/testing/fakePreparationRepository'
import { FakeTourLedger } from '../../../application/testing/fakeTourLedger'
import { FakeUserRepository } from '../../../application/testing/fakeUserRepository'
import { RecordingEventBus } from '../../../application/testing/recordingEventBus'
import { AT } from '../../../application/testing/builders'
import { makeAuthenticateGuest } from '../../../application/usecases/guests/authenticateGuest'
import { asEventId, asGuestId } from '../../../domain/shared/ids'
import type { GuestTokenService } from '../../../application/ports/guestTokenService'
import { createHmacGuestTokenService } from '../../../infrastructure/crypto/hmacGuestTokenService'
import { createTrustedDeviceSigner } from '../../../infrastructure/crypto/hmacStatementSigner'
import { silentLogger } from '../../../infrastructure/logging/pinoLogger'
import { fsStagedUploadStore } from '../../../infrastructure/system/fsStagedUploadStore'
import type { Logger } from '../../../application/ports/logger'
import type { StatementSigner } from '../../../application/ports/statementSigner'
import { errorHandler, requestContext } from '../middleware/errorHandler'
import { attachUser, enforceSessionAge } from '../middleware/authz'
import type { HttpConfig, HttpDeps, SessionPayload } from '../types'

/**
 * A minimal Express app wrapping only the middleware under test.
 *
 * The point of `buildServer(deps)` never calling `listen()` is that the HTTP surface
 * can be exercised with supertest and no open port; this harness is the same idea one
 * level down, so a middleware can be tested without the whole route table.
 *
 * The infrastructure used here is real where it is cheap and honest — the HMAC token
 * service, cookie parsing, session handling — and faked only at the repository
 * boundary. A fake token service would test nothing, since forging a token is exactly
 * what the middleware exists to prevent.
 */

export const TEST_GUEST_SECRET = 'harness-guest-token-secret-at-least-32-chars'
export const TEST_SESSION_SECRET = 'harness-session-secret-at-least-32-characters'

/** The trusted-device cookie's signer for `secret`, built as `main/container.ts` builds it. */
export const trustedDeviceSignerFor = (secret: string): StatementSigner =>
  createTrustedDeviceSigner(secret)

export const testHttpConfig = (overrides: Partial<HttpConfig> = {}): HttpConfig => ({
  isProduction: false,
  publicUrl: 'http://localhost:4300',
  trustProxyHops: 0,
  sessionSecret: TEST_SESSION_SECRET,
  secureCookie: false,
  e2eHooks: false,
  // Off, as on a box that never set `SITE_ADMIN`: every existing HTTP test describes the
  // product a solo install runs. A test about the operator's namespace passes
  // `{ siteAdmin: true }` through `config`, the same way it would any other setting.
  siteAdmin: false,
  // Off, as on a box that never set `SIGNUP`.
  signup: { mode: 'off', rateLimitPerHour: 10 },
  // On, as on a box that never set `HOST_MAIL_NOTICES`: with the default harness mailer (none) nothing is offered.
  hostMailNotices: true,
  // Off, as on a box that never set `GUEST_MAILS`.
  guestMails: false,
  // Off, as on a box that never set `HOST_FEEDBACK`.
  hostFeedback: false,
  // As on a box that never set `ALLOW_CUSTOM_SLUGS` nor `EVENT_SLUG_SUFFIX`: the host may type an address.
  eventSlugs: { custom: true, suffix: 'none' },
  // No ceiling for a new client, as on a box that set no `NEW_CLIENT_*`.
  newClientCeilings: {
    maxEvents: null,
    maxEventsPerPeriod: null,
    maxTotalBytes: null,
    maxEventQuotaBytes: null,
    maxRetentionDays: null,
    maxLiveDays: null,
    clipsAllowed: true,
    booksAllowed: true,
    channelsAllowed: true,
  },
  // Off, as on a box that never set a key: no enrolment is offered and nothing is required of an
  // operator. A test about the second factor passes `secondFactor` through `config`.
  secondFactor: { available: false, requiredForOperators: false },
  // Generous and unreachable by an ordinary test, the same posture `testHttpConfig`
  // already takes for every other limit: a test about the disk guard or the
  // concurrency semaphore (G3-06 / P4-10) overrides this; one that is not must not
  // have to think about it.
  storage: { minFreeDiskBytes: 1_000_000, diskSpacePaths: ['/data', '/media'] },
  uploads: {
    maxBytes: 25_000_000,
    maxFiles: 20,
    maxConcurrentRequests: 1_000,
    maxConcurrentRequestsPerEvent: 1_000,
    maxConcurrentClipRequests: 1_000,
    maxConcurrentClipRequestsPerEvent: 1_000,
    // Far above anything a test queues: no ordinary test is refused by the photograph queue.
    maxQueuedPhotoRequests: 1_000,
    bodyTimeoutMs: 600_000,
  },
  // A clip carries its own limit and its own temp directory. The photo path's ceiling
  // feeds a per-request staging calculation the deployment's memory limit was reasoned
  // against, so the two deliberately do not share one number.
  clips: {
    maxBytes: 80_000_000,
    maxSeconds: 15,
    supported: true,
    uploadTempDir: join(tmpdir(), 'eventslide-test-clips'),
  },
  // A recording is small and goes to disk through its own multer, like a clip.
  voice: {
    maxBytes: 4_000_000,
    uploadTempDir: join(tmpdir(), 'eventslide-test-voice'),
  },
  rateLimits: {
    uploadPerMinute: 12,
    uploadPerIpPerMinute: 300,
    joinPerMinute: 20,
    loginPerMinute: 10,
    reactionPerMinute: 30,
    reactionPerIpPerMinute: 600,
    guestWritePerMinute: 300,
    galleryPerMinute: 60,
    galleryMediaPerMinute: 600,
    guestInvitePerMinute: 200,
    guestRsvpWritePerMinute: 30,
    galleryUnlockPerClient: 10,
    galleryUnlockPerLink: 50,
    eventCreationPerHour: 20,
    invitationsPerHour: 30,
    venuePhotosPerHour: 10,
    bookRequestsPerHour: 20,
    logosPerHour: 10,
  },
  // Off by default: a real `pino-http` instance would write a JSON line to stdout for
  // every request every HTTP test in this repository makes. `accessLog.test.ts` and
  // `logCanary.test.ts` are the two places that turn it on.
  accessLog: { enabled: false },
  // Unchanged from the constants `streamConnectionLimiter` used to hard-code, so a test
  // that never touches this setting describes the same product it always has.
  realtime: { maxStreamsPerClient: 12, maxStreamsTotal: 500 },
  ...overrides,
})

/**
 * The dependencies an HTTP test drives, plus the fakes behind them.
 *
 * Separated from {@link Harness} because two harnesses need exactly this world: the
 * middleware one below, which wraps a handful of handlers, and the server one in
 * `serverHarness.ts`, which drives the real `buildServer()`. Building it twice would
 * let the two drift, and a middleware test passing against a world the real server
 * never assembles is the kind of gap this file exists to close.
 */
export interface TestWorld {
  readonly deps: HttpDeps
  readonly events: FakeEventRepository
  /**
   * The clients the world's events may belong to — linked to `events`, so an event seeded
   * with a `clientId` finds its client's ceilings. A use case built over this world takes it as
   * its own `clients`, which is what lets an HTTP test arrange a client with ceilings and see
   * the real route answer with the real refusal.
   */
  readonly clients: FakeClientRepository
  readonly guests: FakeGuestRepository
  /** The real HMAC service, for a use case a test builds over this world. Not on `deps`: no route reads it. */
  readonly guestTokens: GuestTokenService
  readonly memberships: FakeMembershipRepository
  /** Accounts, for the one thing the HTTP layer asks them: who operates the box. */
  readonly users: FakeUserRepository
  /** Authenticators, for the one thing the HTTP layer asks them: whether an account has one. */
  readonly secondFactors: FakeSecondFactorRepository
  /** Guided tours, for what `GET /api/auth/me` reports an account was shown. */
  readonly tours: FakeTourLedger
  readonly bus: RecordingEventBus
  /** The rehearsal's sessions (spec 38): a draft's wall is served only while one is open. */
  readonly preparation: FakePreparationRepository
  readonly clock: FakeClock
  /** The free-disk-space guard's probe (G3-06 / P4-10), generous until a test says otherwise. */
  readonly diskSpaceChecker: FakeDiskSpaceChecker
  /** Issues a real, correctly signed guest token for the given event and guest. */
  issueGuestToken(eventId: string, guestId: string): string
}

export interface Harness extends TestWorld {
  readonly app: Express
}

/** The fakes and ports, with no Express app around them. */
export const buildTestWorld = (
  config: Partial<HttpConfig> = {},
  options: {
    readonly logger?: Logger
    readonly users?: FakeUserRepository
    readonly secondFactors?: FakeSecondFactorRepository
    readonly tours?: FakeTourLedger
    /** A clock the test already holds, so use cases built beforehand and the server agree on now. */
    readonly clock?: FakeClock
    /** Defaults to a box with no relay, like one that never set SMTP_URL. */
    readonly mailer?: HttpDeps['mailer']
  } = {},
): TestWorld => {
  const clock = options.clock ?? new FakeClock(AT)
  // Linked: an event seeded with a `clientId` names a client that has to exist, exactly as the
  // foreign key says, and a world with no client in it behaves as it always did.
  const clients = new FakeClientRepository()
  const events = new FakeEventRepository({ clients })
  const guests = new FakeGuestRepository()
  // A test that brings its own accounts passes them in, so the session middleware that
  // `buildHarness` mounts ahead of its routes asks the same repository the routes do: the
  // credentials epoch is read there, and two worlds would answer for two sets of people.
  const users = options.users ?? new FakeUserRepository()
  // Linked, because `roleFor` is a join over `users` in SQLite in both directions that
  // matter: the identity columns a moderator list shows, and `disabled_at`, which is what
  // ends an account's authority inside an event. An unlinked fake would answer `owner`
  // for an account this world had switched off, and every HTTP test of that rule would
  // pass against a product that was broken.
  const memberships = new FakeMembershipRepository({ users })
  const secondFactors = options.secondFactors ?? new FakeSecondFactorRepository()
  // Knows no account unless a test brings one that does: every account reads as shown no tour.
  const tours = options.tours ?? new FakeTourLedger()
  const bus = new RecordingEventBus()
  // Silent by default — almost every HTTP test wants no log output at all.
  // `logCanary.test.ts` passes a real logger, because it is the one test asking what a
  // real logger actually writes.
  const logger = options.logger ?? silentLogger()
  const guestTokens = createHmacGuestTokenService({ secret: TEST_GUEST_SECRET })
  const diskSpaceChecker = new FakeDiskSpaceChecker()
  const preparation = new FakePreparationRepository()

  const deps: HttpDeps = {
    clock,
    logger,
    bus,
    events,
    memberships,
    users,
    secondFactors,
    tours,
    preparation,
    authenticateGuest: makeAuthenticateGuest({
      events,
      guests,
      tokens: guestTokens,
      clock,
      logger,
    }),
    mailer: options.mailer ?? { canDeliver: false },
    diskSpaceChecker,
    // An empty queue, as on a box with nothing waiting at the gate.
    photoQueueDepth: () => 0,
    // The real adapter, not a fake: multer writes real files in a clip test and the route must
    // read and delete those same files.
    stagedUploads: fsStagedUploadStore,
    trustedDeviceSigner: trustedDeviceSignerFor(TEST_SESSION_SECRET),
    config: testHttpConfig(config),
  }

  return {
    deps,
    events,
    clients,
    guests,
    guestTokens,
    diskSpaceChecker,
    memberships,
    users,
    secondFactors,
    tours,
    preparation,
    bus,
    clock,
    issueGuestToken: (eventId, guestId) =>
      guestTokens.issue({
        // The harness deals in plain strings, so the sanctioned id casts belong here —
        // this is the same boundary at which a repository maps a row into the domain.
        eventId: asEventId(eventId),
        guestId: asGuestId(guestId),
        issuedAt: clock.now(),
      }),
  }
}

export interface HarnessOptions {
  readonly config?: Partial<HttpConfig>
  /**
   * Wires the routes under test. Receives the harness's deps plus a helper that logs a
   * fake user in, so a test does not have to drive a real login to reach an
   * authenticated route.
   */
  readonly routes: (app: Express, deps: HttpDeps, world: TestWorld) => void
  /**
   * Whether to mount `express-session`. On by default, because almost every route
   * needs a principal.
   *
   * Turning it off is how a test reaches the case `attachUser` guards against: identity
   * resolution running where no session exists at all. `server.ts` always mounts the
   * session first, so that ordering can only be broken by a future edit — and the
   * failure it would cause is a `TypeError` answered as a 500 on a public route, which
   * is worth one test rather than one `?.`.
   */
  readonly withSession?: boolean
  /**
   * The accounts of the world, when the test builds its own. Omitted, the harness makes an
   * empty set. Passing them is what keeps `enforceSessionAge`, which reads the credentials
   * epoch from the account, and the routes behind it looking at the same people.
   */
  readonly users?: FakeUserRepository
  /** Whether the box can mail. Defaults to no relay, like a box that never set SMTP_URL. */
  readonly mailer?: HttpDeps['mailer']
  /** A logger the test reads back. Defaults to a silent one. */
  readonly logger?: Logger
}

/**
 * Signs a session in, for tests that need an authenticated caller.
 *
 * `issuedAt` defaults to the harness clock's own instant rather than to the wall clock,
 * because `enforceSessionAge` compares the two: a fixture stamped with the real `now`
 * against a `FakeClock` fixed at {@link AT} would be a session from months in the future,
 * and every test would be measuring the wrong thing. A test about the cap passes its own.
 */
export const signInAs =
  (payload: SessionPayload): RequestHandler =>
  (req, res) => {
    const stamped: SessionPayload = { issuedAt: AT.getTime(), ...payload }
    Object.assign(req.session as unknown as SessionPayload, stamped)
    res.status(204).end()
  }

export const buildHarness = ({
  config = {},
  routes,
  withSession = true,
  users,
  mailer,
  logger: suppliedLogger,
}: HarnessOptions): Harness => {
  const world = buildTestWorld(config, {
    ...(users === undefined ? {} : { users }),
    ...(mailer === undefined ? {} : { mailer }),
    ...(suppliedLogger === undefined ? {} : { logger: suppliedLogger }),
  })
  const { deps } = world
  const httpConfig = deps.config
  const logger = deps.logger

  const app = express()
  app.use(express.json())
  app.use(cookieParser())
  if (withSession) {
    app.use(
      session({
        secret: httpConfig.sessionSecret,
        resave: false,
        saveUninitialized: false,
        cookie: { httpOnly: true, sameSite: 'lax', secure: httpConfig.secureCookie },
      }),
    )
  }
  app.use(requestContext(logger))
  // The same order `server.ts` mounts, and it has to be: a middleware test that never
  // ran the absolute session cap would be testing a stack the product does not assemble.
  app.use(enforceSessionAge(deps))
  app.use(attachUser())

  routes(app, deps, world)

  app.use(errorHandler())

  return { app, ...world }
}
