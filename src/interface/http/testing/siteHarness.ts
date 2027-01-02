import session from 'express-session'
import type { Express } from 'express'
import type { OperatorResetLinks } from '../../../domain/clients/operatorGuard'
import type { NewClientDefaults } from '../../../domain/clients/newClientCeilings'
import { asUserId } from '../../../domain/shared/ids'
import { EmailAddress } from '../../../domain/users/emailAddress'
import type { User } from '../../../domain/users/user'
import { makeAcceptInvitation } from '../../../application/usecases/auth/acceptInvitation'
import { makeIssueInvitation } from '../../../application/usecases/auth/issueInvitation'
import { makeIssuePasswordResetForAccount } from '../../../application/usecases/auth/issuePasswordResetForAccount'
import { makePreviewInvitation } from '../../../application/usecases/auth/previewInvitation'
import { makeApproveInvitation } from '../../../application/usecases/clients/approveInvitation'
import { makeApprovePasswordReset } from '../../../application/usecases/clients/approvePasswordReset'
import { makeCreateClient } from '../../../application/usecases/clients/createClient'
import { makeGetClientLimits } from '../../../application/usecases/clients/getClientLimits'
import {
  makeGetPushKey,
  makeUnsubscribePushEverywhere,
} from '../../../application/usecases/push/pushSubscriptions'
import { makeListClientAudit } from '../../../application/usecases/clients/listClientAudit'
import { makeListPendingInvitations } from '../../../application/usecases/clients/listPendingInvitations'
import { makeInviteToClientAsOperator } from '../../../application/usecases/clients/inviteToClientAsOperator'
import { makeProvisionClientOwner } from '../../../application/usecases/clients/provisionClientOwner'
import { makeApproveSignup } from '../../../application/usecases/signups/approveSignup'
import { SqliteHostAnnouncementRepository } from '../../../infrastructure/db/sqliteHostAnnouncementRepository'
import {
  makeDeleteSiteFeedback,
  makeListSiteFeedback,
  makeSetSiteFeedbackStatus,
} from '../../../application/usecases/feedback/siteFeedback'
import { SqliteHostFeedbackRepository } from '../../../infrastructure/db/sqliteHostFeedbackRepository'
import { makeListHostAnnouncements } from '../../../application/usecases/site/listHostAnnouncements'
import { makeSendHostAnnouncement } from '../../../application/usecases/site/sendHostAnnouncement'
import { makeGetSignupOrigins } from '../../../application/usecases/signups/getSignupOrigins'
import { makeGetSiteSignupPages } from '../../../application/usecases/signups/getSiteSignupPages'
import { makeListSignupsForOperator } from '../../../application/usecases/signups/listSignupsForOperator'
import { makeRefuseSignup } from '../../../application/usecases/signups/refuseSignup'
import { makeRenameClient } from '../../../application/usecases/clients/renameClient'
import { makeResumeClient } from '../../../application/usecases/clients/resumeClient'
import { makeDisableAccount } from '../../../application/usecases/auth/disableAccount'
import { makeEnableAccount } from '../../../application/usecases/auth/enableAccount'
import { makeOffboardClient } from '../../../application/usecases/clients/offboardClient'
import { makeEraseClient } from '../../../application/usecases/clients/eraseClient'
import { makeFinalizeClient } from '../../../application/usecases/clients/finalizeOffboardedClients'
import { InMemoryMediaStore } from '../../../application/testing/inMemoryMediaStore'
import { makeDeleteAccount } from '../../../application/usecases/site/deleteAccount'
import { makeStepUp } from '../../../application/usecases/auth/stepUp'
import { makeDeleteOwnAccount } from '../../../application/usecases/auth/deleteOwnAccount'
import { SqliteAccountHoldings } from '../../../infrastructure/db/sqliteAccountHoldings'
import { makeSetClientCeilings } from '../../../application/usecases/clients/setClientCeilings'
import { makeSuspendClient } from '../../../application/usecases/clients/suspendClient'
import { makeGetSiteEventState } from '../../../application/usecases/site/getSiteEventState'
import { makeGetSiteGuestbookState } from '../../../application/usecases/site/getSiteGuestbookState'
import { makeGetSitePhotoState } from '../../../application/usecases/site/getSitePhotoState'
import { makeLookupSiteEvents } from '../../../application/usecases/site/lookupSiteEvents'
import { makeSetEventPurgeHold } from '../../../application/usecases/site/setEventPurgeHold'
import { makeSetEventTakedown } from '../../../application/usecases/site/setEventTakedown'
import { makeSetGuestbookTakedown } from '../../../application/usecases/site/setGuestbookTakedown'
import { makeSetPhotoTakedown } from '../../../application/usecases/site/setPhotoTakedown'
import { makeGetActivationFunnel } from '../../../application/usecases/site/getActivationFunnel'
import { makeGetSiteStats } from '../../../application/usecases/site/getSiteStats'
import { SqliteSiteStatsReader } from '../../../infrastructure/db/sqliteSiteStatsReader'
import { makeGetDiagnostic } from '../../../application/usecases/site/getDiagnostic'
import { makeGetServerStatus } from '../../../application/usecases/site/getServerStatus'
import { createHistoryBuffer } from '../../../domain/site/serverHistory'
import { FakeMailBudget } from '../../../application/testing/fakeMailBudget'
import {
  FakeHttpMetrics,
  FakeLiveLoad,
  FakeServerProbe,
} from '../../../application/testing/fakeServerMonitor'
import { SqliteServerFacts } from '../../../infrastructure/db/sqliteServerFacts'
import { SqliteWallOwners } from '../../../infrastructure/db/sqliteWallOwners'
import { SqliteSiteMetricsDaily } from '../../../infrastructure/db/sqliteSiteMetricsDaily'
import { staticBoxFacts } from '../../../infrastructure/diagnostic/staticBoxFacts'
import type { BoxFacts } from '../../../domain/site/diagnostic'
import { makeListSiteAccounts } from '../../../application/usecases/site/listSiteAccounts'
import { makeListSiteAudit } from '../../../application/usecases/site/listSiteAudit'
import { makeGetSiteClientStats } from '../../../application/usecases/site/getSiteClientStats'
import { makeListSiteClientEvents } from '../../../application/usecases/site/listSiteClientEvents'
import { makeListSiteClients } from '../../../application/usecases/site/listSiteClients'
import type { Logger } from '../../../application/ports/logger'
import type {
  TakedownHook,
  TakedownNoticePreparer,
} from '../../../application/usecases/notices/notifyTakedown'
import type { Mailer } from '../../../application/ports/mailer'
import { AT } from '../../../application/testing/builders'
import { RecordingEventBus } from '../../../application/testing/recordingEventBus'
import { FakeClock } from '../../../application/testing/fakeClock'
import { FakeMailer } from '../../../application/testing/fakeMailer'
import { FakePushSubscriptionRepository } from '../../../application/testing/fakePushSubscriptionRepository'
import { FakePasswordHasher } from '../../../application/testing/fakePasswordHasher'
import type { SiteWorld } from '../../../application/testing/fakeSiteOverview'
import { createSequentialIdGenerator } from '../../../infrastructure/crypto/sequentialIdGenerator'
import { sha256SecretTokens } from '../../../infrastructure/crypto/sha256SecretTokens'
import type { Db } from '../../../infrastructure/db/connection'
import { SqliteAccountTokenRepository } from '../../../infrastructure/db/sqliteAccountTokenRepository'
import { SqliteAuditLog } from '../../../infrastructure/db/sqliteAuditLog'
import { SqliteClientRepository } from '../../../infrastructure/db/sqliteClientRepository'
import { SqliteEventRepository } from '../../../infrastructure/db/sqliteEventRepository'
import { SqliteInvitationAcceptance } from '../../../infrastructure/db/sqliteInvitationAcceptance'
import { SqliteMembershipRepository } from '../../../infrastructure/db/sqliteMembershipRepository'
import { SqliteGuestbookRepository } from '../../../infrastructure/db/sqliteGuestbookRepository'
import { SqlitePhotoRepository } from '../../../infrastructure/db/sqlitePhotoRepository'
import { SqliteSecondFactorRepository } from '../../../infrastructure/db/sqliteSecondFactorRepository'
import { SqliteSignupRepository } from '../../../infrastructure/db/sqliteSignupRepository'
import { SqliteActivationFunnel } from '../../../infrastructure/db/sqliteActivationFunnel'
import { SqliteSiteClientStats } from '../../../infrastructure/db/sqliteSiteClientStats'
import { SqliteSiteOverview } from '../../../infrastructure/db/sqliteSiteOverview'
import { SqliteUserRepository } from '../../../infrastructure/db/sqliteUserRepository'
import {
  migratedDb,
  revealDatabase,
  sqliteWorld,
} from '../../../infrastructure/db/testing/sqliteSiteWorld'
import { silentLogger } from '../../../infrastructure/logging/pinoLogger'
import { nullMailer } from '../../../infrastructure/mail/nullMailer'
import type { HttpConfig } from '../types'
import { buildServerHarness } from './serverHarness'
import { signedInAs, signInByAddress, type Caller } from './signIn'

/**
 * The operator's namespace over the wire, **with real storage under it** (`/api/site`, G2-14).
 *
 * The whole server is `buildServer()`, and the use cases the operator's routes call are the real
 * ones, built the way `src/main/usecases.ts` builds them, over the real SQLite adapters on an
 * in-memory database. The only doubles are the clock, the mailer (a recorder, or the production
 * `nullMailer` when the box has no relay), the password hasher and the sign-in itself, which is
 * the one stand-in that matters: the account behind an address is chosen by the test, so a case
 * says **who** is asking without driving a login.
 *
 * Why SQLite and not the in-memory fakes the other HTTP suites use. What this suite is about is
 * what an operator **sees** after a route has changed something, and the operator's read model
 * (`SiteOverview`) is a set of joins over six tables. A fake that kept its own copy of the world
 * could pass while the real read model said something else, and the content sweep is only worth
 * running against the statements that will run in production. Storage is cheap here (a
 * `:memory:` database per test, migrated in milliseconds), and `siteOverviewContract` already
 * holds the fake and the adapter to one behaviour.
 *
 * **Sessions are stamped, not earned.** Passing a second factor and confirming a step-up are
 * the subject of `secondFactorRoutes.test.ts`, which drives the real use cases. Here they are
 * facts about a session (`secondFactorAt`, `stepUpAt`), written into the server-side store the
 * way the real routes write them, so that a case can say "an operator who has not passed the
 * factor" or "whose step-up lapsed a minute ago" in one line.
 */

export const PUBLIC_URL = 'http://localhost:4300'

/** The facts the harness's diagnostic reads: all but two on, so a test can tell which is which. */
export const HARNESS_BOX_FACTS: BoxFacts = {
  ffmpeg: true,
  voiceEnabled: false,
  voiceAvailable: false,
  publicUrlHttps: false,
  microphoneAllowed: true,
  vapid: true,
  smtp: true,
  telegram: true,
}
/** The version the harness's server monitor reports for the application. */
export const HARNESS_APP_VERSION = '3.26.0-test'
export const OPERATOR_ADDRESS = 'operateur@example.test'
export const SELF_HOST_LINK = 'https://docs.example.test/self-host'
export const OPERATOR_ID = '11111111-1111-4111-8111-111111111111'

export interface SiteHarnessOptions {
  /** Whether the box can mail. Default `delivers`; `none` is the production `nullMailer`. */
  readonly mail?: 'delivers' | 'none'
  /** `OPERATOR_RESET_LINKS`. Default `mailOnly`, the default of every box. */
  readonly resetLinks?: OperatorResetLinks
  /** `REQUIRE_OPERATOR_2FA`. Default off, like a self-hosted box. */
  readonly secondFactorRequired?: boolean
  /** `SITE_ADMIN`. Default on: this suite is about the namespace being there. */
  readonly siteAdmin?: boolean
  /** `NEW_CLIENT_*`. Default none, like a box that set none. */
  readonly newClientDefaults?: NewClientDefaults
  /** Anything else `HttpConfig` carries. */
  readonly config?: Partial<HttpConfig>
  /** What the server and the use cases log to. Silent unless a case is about what a box writes. */
  readonly logger?: Logger
  /** Told of each operator act that may write to the host (spec 32, A4): a case about what the routes hand the use cases. */
  readonly notice?: TakedownHook
  /** The notice of an erasure, read before the client goes (`eraseClient`), only when a case asks for it. */
  readonly prepareNotice?: TakedownNoticePreparer
}

/** What a session may be stamped with: the two facts `requireSecondFactor` and `requireStepUp` read. */
export interface SessionStamps {
  readonly secondFactorAt?: number
  readonly stepUpAt?: number
}

const NO_DEFAULTS: NewClientDefaults = {
  maxEvents: null,
  maxEventsPerPeriod: null,
  maxTotalBytes: null,
  maxEventQuotaBytes: null,
  maxRetentionDays: null,
  maxLiveDays: null,
  clipsAllowed: true,
  booksAllowed: true,
  channelsAllowed: true,
}

export interface SiteHarness {
  readonly app: Express
  readonly db: Db
  /** Plant clients, events, photographs, guests and the rest, through the real repositories. */
  readonly world: SiteWorld
  readonly clock: FakeClock
  /** What the harness's server monitor reads: change a field to describe another box. */
  readonly serverMonitor: {
    readonly probe: FakeServerProbe
    readonly http: FakeHttpMetrics
    readonly load: FakeLiveLoad
  }
  /** The recorder behind a box that mails; `null` on a box with no relay. */
  readonly mailer: FakeMailer | null
  /** Every row of every table, as one string: what a sweep proves its plants were written to. */
  readonly reveal: () => string
  readonly sessions: session.MemoryStore
  /**
   * The repositories the server reads, for a case that arranges or inspects state the routes do
   * not offer (an event owner's membership, a client's stored suspension, a token's state).
   */
  readonly repos: {
    readonly clients: SqliteClientRepository
    readonly events: SqliteEventRepository
    readonly memberships: SqliteMembershipRepository
    readonly tokens: SqliteAccountTokenRepository
    readonly users: SqliteUserRepository
    readonly audit: SqliteAuditLog
    readonly guestbook: SqliteGuestbookRepository
    readonly signups: SqliteSignupRepository
    readonly hostFeedback: SqliteHostFeedbackRepository
  }
  /** Seeds an account and makes it one the stub sign-in knows by its address. */
  addAccount(user: User): Promise<void>
  /**
   * Makes an account the server created itself (by accepting an invitation) one the stub
   * sign-in knows by its address. `false` when there is no such account.
   */
  recognise(address: string): Promise<boolean>
  /** Signed in as the account behind this address, and nothing stamped on the session. */
  signIn(address: string): Promise<Caller>
  /** Writes the second-factor and step-up facts into every session this account has. */
  stamp(userId: string, stamps: SessionStamps): Promise<void>
  /**
   * The operator, signed in and **fully entitled**: the second factor passed where the box asks
   * for one, and a step-up confirmed this very instant.
   */
  signInAsOperator(): Promise<Caller>
}

export const buildSiteHarness = (options: SiteHarnessOptions = {}): SiteHarness => {
  const db = migratedDb()
  const world = sqliteWorld(db)
  const clock = new FakeClock(AT)
  const serverProbe = new FakeServerProbe()
  const serverHttp = new FakeHttpMetrics(() => clock.now().getTime())
  const serverLoad = new FakeLiveLoad()
  /** The notice to the host, only when a case asks for it (spec 32, A4): `{}` spreads nothing in. */
  const noticeOf = options.notice === undefined ? {} : { notice: options.notice }
  const bus = new RecordingEventBus()

  const users = new SqliteUserRepository(db)
  const clients = new SqliteClientRepository(db)
  const events = new SqliteEventRepository(db)
  const memberships = new SqliteMembershipRepository(db)
  const photos = new SqlitePhotoRepository(db)
  const guestbook = new SqliteGuestbookRepository(db)
  const tokens = new SqliteAccountTokenRepository(db)
  const audit = new SqliteAuditLog(db)
  const signups = new SqliteSignupRepository(db)
  const media = new InMemoryMediaStore()
  const hostAnnouncements = new SqliteHostAnnouncementRepository(db)
  const hostFeedback = new SqliteHostFeedbackRepository(db)
  const overview = new SqliteSiteOverview(db)
  const secondFactors = new SqliteSecondFactorRepository(db)
  const acceptance = new SqliteInvitationAcceptance(db)
  const ids = createSequentialIdGenerator()
  const secrets = sha256SecretTokens
  const hasher = new FakePasswordHasher()
  const logger = options.logger ?? silentLogger()

  const recorder = options.mail === 'none' ? null : new FakeMailer()
  const mailer: Mailer = recorder ?? nullMailer

  const issueInvitation = makeIssueInvitation({
    tokens,
    secrets,
    mailer,
    ids,
    clock,
    logger,
    publicUrl: PUBLIC_URL,
  })
  const provisionClientOwner = makeProvisionClientOwner({
    createClient: makeCreateClient({ clients, ids, clock }),
    issueInvitation,
    clients,
    tokens,
    newClientDefaults: options.newClientDefaults ?? NO_DEFAULTS,
    audit,
    clock,
  })
  const readers = { tokens, secrets, events, clients, memberships, users }
  const accountDeleter = makeDeleteAccount({
    users,
    clients,
    holdings: new SqliteAccountHoldings(db),
    audit,
    clock,
  })

  const accounts: Record<string, string> = {}
  const sessions = new session.MemoryStore()
  const secondFactorRequired = options.secondFactorRequired ?? false

  const harness = buildServerHarness({
    sessionStore: sessions,
    logger,
    clock,
    config: {
      siteAdmin: options.siteAdmin ?? true,
      // On: the operator's feedback page is part of the namespace this suite is about (spec 43).
      hostFeedback: true,
      secondFactor: { available: secondFactorRequired, requiredForOperators: secondFactorRequired },
      ...options.config,
    },
    deps: { events, memberships, users, secondFactors, mailer },
    usecases: {
      authenticateUser: signInByAddress(accounts),

      listSiteClients: makeListSiteClients({ overview }),
      listSiteClientEvents: makeListSiteClientEvents({ overview }),
      getSiteClientStats: makeGetSiteClientStats({ stats: new SqliteSiteClientStats(db) }),
      listSiteAccounts: makeListSiteAccounts({ overview }),
      listSiteAudit: makeListSiteAudit({ audit }),
      getDiagnostic: makeGetDiagnostic({ facts: staticBoxFacts(HARNESS_BOX_FACTS) }),
      getServerStatus: makeGetServerStatus({
        probe: serverProbe,
        http: serverHttp,
        load: serverLoad,
        facts: new SqliteServerFacts(db),
        wallOwners: new SqliteWallOwners(db),
        history: createHistoryBuffer(),
        daily: new SqliteSiteMetricsDaily(db),
        mailBudget: new FakeMailBudget(100),
        boxFacts: staticBoxFacts(HARNESS_BOX_FACTS),
        signupGuard: async () => true,
        clock,
        appVersion: HARNESS_APP_VERSION,
        minFreeDiskBytes: 2_000_000_000,
        signupRequiredBytes: 22_000_000_000,
        mailDailyCap: 100,
      }),
      getActivationFunnel: makeGetActivationFunnel({
        funnel: new SqliteActivationFunnel(db),
        clock,
      }),

      getSiteStats: makeGetSiteStats({
        stats: new SqliteSiteStatsReader(db),
        clock,
        timeZone: 'UTC',
      }),

      provisionClientOwner,
      listSignupsForOperator: makeListSignupsForOperator({ signups, users, clock }),
      getSignupOrigins: makeGetSignupOrigins({ signups, clock }),
      getSiteSignupPages: makeGetSiteSignupPages({ signups, clock }),
      approveSignup: makeApproveSignup({ signups, provisionClientOwner, audit, clock, logger }),
      sendHostAnnouncement: makeSendHostAnnouncement({
        announcements: hostAnnouncements,
        audit,
        ids,
        clock,
        mailer,
      }),
      listHostAnnouncements: makeListHostAnnouncements({ announcements: hostAnnouncements }),
      listSiteFeedback: makeListSiteFeedback({ feedback: hostFeedback }),
      setSiteFeedbackStatus: makeSetSiteFeedbackStatus({ feedback: hostFeedback, audit, clock }),
      deleteSiteFeedback: makeDeleteSiteFeedback({ feedback: hostFeedback, clock }),
      refuseSignup: makeRefuseSignup({
        signups,
        mailer,
        audit,
        clock,
        logger,
        selfHostLink: SELF_HOST_LINK,
        replyTo: null,
      }),
      renameClient: makeRenameClient({ clients, audit, clock }),
      setClientCeilings: makeSetClientCeilings({ clients, audit, clock }),
      suspendClient: makeSuspendClient({ clients, audit, clock, ...noticeOf }),
      resumeClient: makeResumeClient({ clients, audit, clock, ...noticeOf }),
      setPhotoTakedown: makeSetPhotoTakedown({ photos, audit, bus, clock, ...noticeOf }),
      lookupSiteEvents: makeLookupSiteEvents({ events }),
      getSiteEventState: makeGetSiteEventState({ events }),
      getSitePhotoState: makeGetSitePhotoState({ photos }),
      getSiteGuestbookState: makeGetSiteGuestbookState({ guestbook }),
      setGuestbookTakedown: makeSetGuestbookTakedown({ guestbook, audit, bus, clock, ...noticeOf }),
      setEventTakedown: makeSetEventTakedown({ events, audit, bus, clock, ...noticeOf }),
      setEventPurgeHold: makeSetEventPurgeHold({ events, audit, clock }),
      offboardClient: makeOffboardClient({ clients, events, audit, clock, ...noticeOf }),
      eraseClient: makeEraseClient({
        clients,
        events,
        media,
        memberships,
        signups,
        finalizeClient: makeFinalizeClient({
          clients,
          users,
          holdings: new SqliteAccountHoldings(db),
          audit,
          clock,
        }),
        audit,
        clock,
        ...(options.prepareNotice === undefined ? {} : { notice: options.prepareNotice }),
      }),
      disableAccount: makeDisableAccount({ users, clients, audit, clock }),
      enableAccount: makeEnableAccount({ users, clients, audit, clock }),
      deleteOwnAccount: makeDeleteOwnAccount({
        // No account here has an authenticator, so the factor is never asked for.
        stepUp: makeStepUp({
          users,
          factors: secondFactors,
          hasher,
          verifySecondFactor: async () => {
            throw new Error('the site harness enrols no second factor')
          },
        }),
        deleteAccount: accountDeleter,
      }),
      deleteAccount: accountDeleter,
      inviteToClientAsOperator: makeInviteToClientAsOperator({
        users,
        clients,
        tokens,
        issueInvitation,
        audit,
        clock,
      }),
      issuePasswordResetForAccount: makeIssuePasswordResetForAccount({
        users,
        clients,
        tokens,
        secrets,
        mailer,
        ids,
        clock,
        logger,
        publicUrl: PUBLIC_URL,
        mode: options.resetLinks ?? 'mailOnly',
        audit,
      }),
      approveInvitation: makeApproveInvitation({ users, clients, tokens, audit, clock }),
      // What the client's own space reads (G2-16), so a case can say what the owner sees of an act.
      getClientLimits: makeGetClientLimits({ clients, photos, signups, clock }),
      // Web Push off (no VAPID keys): the key is `null` for every signed-in caller alike.
      getPushKey: makeGetPushKey(null),
      unsubscribePushEverywhere: makeUnsubscribePushEverywhere({
        subscriptions: new FakePushSubscriptionRepository(),
        push: null,
      }),
      listClientAudit: makeListClientAudit({ clients, audit }),
      listPendingInvitations: makeListPendingInvitations({ clients, tokens, clock }),
      approvePasswordReset: makeApprovePasswordReset({ users, clients, tokens, audit, clock }),

      previewInvitation: makePreviewInvitation({ ...readers, clock }),
      acceptInvitation: makeAcceptInvitation({
        ...readers,
        hasher,
        acceptance,
        ids,
        clock,
      }),
    },
  })

  const addAccount = async (user: User): Promise<void> => {
    await world.addAccount(user)
    accounts[user.email.value] = user.id
  }

  const recognise = async (address: string): Promise<boolean> => {
    const parsed = EmailAddress.create(address)
    if (!parsed.ok) return false
    const found = await users.findByEmail(parsed.value)
    if (found === null) return false
    accounts[found.email.value] = found.id
    return true
  }

  const stamp = (userId: string, stamps: SessionStamps): Promise<void> =>
    new Promise((resolve, reject) => {
      sessions.all((error: unknown, all?: unknown) => {
        if (error !== null && error !== undefined) {
          reject(error instanceof Error ? error : new Error('the session store failed'))
          return
        }
        const entries =
          typeof all === 'object' && all !== null
            ? Object.entries(all as Record<string, Record<string, unknown>>)
            : []
        const mine = entries.filter(([, payload]) => payload['userId'] === asUserId(userId))
        let pending = mine.length
        if (pending === 0) {
          resolve()
          return
        }
        for (const [sid, payload] of mine) {
          sessions.set(
            sid,
            { ...payload, ...stamps } as session.SessionData,
            (failure: unknown) => {
              if (failure !== null && failure !== undefined) {
                reject(failure instanceof Error ? failure : new Error('the session store failed'))
                return
              }
              pending -= 1
              if (pending === 0) resolve()
            },
          )
        }
      })
    })

  const signInAsOperator = async (): Promise<Caller> => {
    const caller = await signedInAs(harness.app, OPERATOR_ADDRESS)
    const now = clock.now().getTime()
    await stamp(OPERATOR_ID, {
      stepUpAt: now,
      ...(secondFactorRequired ? { secondFactorAt: now } : {}),
    })
    return caller
  }

  return {
    app: harness.app,
    db,
    world,
    clock,
    serverMonitor: { probe: serverProbe, http: serverHttp, load: serverLoad },
    mailer: recorder,
    reveal: () => revealDatabase(db),
    sessions,
    repos: { clients, events, memberships, tokens, users, audit, guestbook, signups, hostFeedback },
    addAccount,
    recognise,
    signIn: (address) => signedInAs(harness.app, address),
    stamp,
    signInAsOperator,
  }
}
