import type { SignupMode } from '../../domain/signups/signupMode'
import type { NewClientDefaults } from '../../domain/clients/newClientCeilings'
import type { Event } from '../../domain/events/event'
import type { EventRole } from '../../domain/events/eventRole'
import type { Guest } from '../../domain/guests/guest'
import type { EventId, UserId } from '../../domain/shared/ids'
import type { SlugSuffixMode } from '../../domain/shared/slug'
import type { Clock } from '../../application/ports/clock'
import type { Logger } from '../../application/ports/logger'
import type { StatementSigner } from '../../application/ports/statementSigner'
import type { EventBus } from '../../application/ports/eventBus'
import type { EventRepository } from '../../application/ports/eventRepository'
import type {
  AuthState,
  MembershipRepository,
  UserRepository,
} from '../../application/ports/userRepository'
import type { AuthenticateGuest } from '../../application/usecases/guests/authenticateGuest'
import type { Mailer } from '../../application/ports/mailer'
import type { SecondFactorRepository } from '../../application/ports/secondFactorRepository'
import type { TourLedger } from '../../application/ports/tourLedger'
import type { PreparationRepository } from '../../application/ports/preparationRepository'
import type { AccessLogOptions } from './middleware/accessLog'
import type { DiskSpaceChecker } from '../../application/ports/diskSpace'
import type { StagedUploadStore } from '../../application/ports/stagedUploadStore'

/**
 * The two principals, and nothing in between.
 *
 * A request carries at most one. There is deliberately no "logged in" principal without
 * a role: authorization is always answered against the event in the URL, never against
 * the mere existence of a session. 1.0 had a single `isAuthenticated` check and a
 * `partyId` column on the user row, so every authenticated user was implicitly
 * authorized for their one party and there was no notion of a role at all.
 */
export interface UserPrincipal {
  readonly kind: 'user'
  readonly userId: UserId
  readonly email: string
}

export interface GuestPrincipal {
  readonly kind: 'guest'
  readonly guest: Guest
  readonly eventId: EventId
}

/**
 * Everything the authorization middleware resolved, attached to the request.
 *
 * `event` and `role` are populated by `requireCapability`/`requireGuest` after they have
 * looked the event up — so a handler never repeats the lookup, and never has to
 * remember to scope a query by an id it read from the path itself.
 *
 * `authState` is populated the first time anything asks `resolveAuthState` (in
 * `middleware/authz.ts`) for the signed-in principal's credential state, and cached here
 * for the rest of the request. That is what makes "one read per request" true across
 * `requirePasswordCurrent`, `requireUser` and `GET /api/auth/me`, which would otherwise
 * each ask `UserRepository.authStateFor` on their own: whichever of them runs first
 * fills it, and the others reuse the answer rather than asking storage again.
 */
export interface RequestContext {
  readonly requestId: string
  readonly logger: Logger
  user?: UserPrincipal
  guest?: GuestPrincipal
  event?: Event
  role?: EventRole
  authState?: AuthState
}

/** What the HTTP layer is given. Ports and use cases only — never an adapter. */
export interface HttpDeps {
  readonly clock: Clock
  readonly logger: Logger
  readonly bus: EventBus
  readonly events: EventRepository
  readonly memberships: MembershipRepository
  /**
   * Two methods, deliberately: what the caller may do on the box, and everything else
   * authorization reads about the account behind the session — whether it may still act
   * at all, and whether it must change its password before anything else.
   *
   * Neither has any business being able to read an account's hash, rename it or delete
   * it. `SqliteUserRepository` satisfies this structurally, so the composition root
   * passes the whole adapter and the HTTP layer still cannot reach the rest of it.
   */
  readonly users: Pick<UserRepository, 'siteRoleFor' | 'authStateFor'>
  /**
   * One fact about an account's second factor: whether it has a confirmed one (`GET /api/auth/me`
   * says so, and the console routes on it). `find` returns the sealed secret too, so the type
   * narrows the *methods* and not the fields: `secondFactorStatusOf` in `authRoutes.ts` is the one
   * reader, it reads `confirmedAt` and nothing else, and a second reader is a review blocker.
   */
  readonly secondFactors: Pick<SecondFactorRepository, 'find'>
  /**
   * Whether a rehearsal is open (spec 38): the one read that lets a draft's wall, stream and media be served
   * in preparation mode. Absent, a draft is never served: it is the same answer as an unknown event.
   */
  readonly preparation?: Pick<PreparationRepository, 'findTestSession'>
  /** The guided tours an account was shown, which `GET /api/auth/me` reports. Read only. */
  readonly tours: Pick<TourLedger, 'seenBy'>
  /**
   * What `requireGuest` asks about a device token: the one implementation of "which guest of
   * which event is this, and may they be here", which also stamps the guest as seen.
   */
  readonly authenticateGuest: AuthenticateGuest
  /**
   * One fact about the mailer: whether it can deliver. It is what `/api/about` publishes as
   * `features.forgotPassword`, and it is the same fact `requestPasswordReset` answers
   * `404 feature.unavailable` from, so the flag the sign-in page reads cannot disagree with
   * the route it would call. Nothing in the HTTP layer sends a message.
   */
  readonly mailer: Pick<Mailer, 'canDeliver'>
  /**
   * The free-disk-space guard's probe (G3-06 / P4-10). A port, not an adapter, for the
   * usual reason: `src/interface/http` may not import `node:fs`, and a test must be
   * able to stand in a nearly full disk without filling a real one.
   */
  readonly diskSpaceChecker: DiskSpaceChecker
  /**
   * How many photograph requests are waiting for their turn at the processing gate right now. A
   * narrow read-only view of the gate (this layer may not reach into it), read on each upload
   * to refuse one when the queue is at its bound (`uploads.maxQueuedPhotoRequests`).
   */
  readonly photoQueueDepth: () => number
  /**
   * Reads and deletes the files multer staged on disk (a clip upload). A port for the same
   * reason: this layer may not import `node:fs`.
   */
  readonly stagedUploads: StagedUploadStore
  /**
   * Signs the trusted-device cookie of the sign-in throttle (ARCH-04): the box's one
   * `StatementSigner`, under its own key. A port because this layer may not import the adapter.
   */
  readonly trustedDeviceSigner: StatementSigner
  readonly config: HttpConfig
}

/**
 * The slice of configuration the HTTP layer needs. A narrow view rather than the whole
 * `AppConfig`, so a route cannot quietly start depending on a database path.
 */
export interface HttpConfig {
  readonly isProduction: boolean
  readonly publicUrl: string
  readonly trustProxyHops: number
  readonly sessionSecret: string
  readonly secureCookie: boolean
  readonly e2eHooks: boolean
  /**
   * `SITE_ADMIN=on` (docs/ROADMAP.md §10.9). Read once, by `buildServer`, to decide
   * whether the operator's namespace `/api/site` is mounted at all.
   *
   * Not an authorization input, and no handler may treat it as one: every route under
   * that namespace is behind `requireOperator` whatever this says, so turning it on grants
   * nothing to anybody who is not the operator. It decides how much surface exists.
   */
  readonly siteAdmin: boolean
  /**
   * Self-service signup (spec 31, ADR 0018). `mode` is `SIGNUP`: while it is `off` the three public
   * routes answer `404 feature.unavailable`, and `/api/about` publishes it as `features.signup` so the
   * sign-in page can offer the link. `rateLimitPerHour` is `SIGNUP_RATE_LIMIT_PER_HOUR`, per client address.
   */
  readonly signup: { readonly mode: SignupMode; readonly rateLimitPerHour: number }
  /**
   * `HOST_MAIL_NOTICES` is not `off` (spec 32, ADR 0019). With a mailer that delivers it is
   * `features.hostMail` in `/api/about` and `available` in `GET /api/me/mail-preferences`: whether the
   * account's "E-mails" switches mean anything on this box.
   */
  readonly hostMailNotices: boolean
  /**
   * `GUEST_MAILS=on` (spec 45, ADR 0030). With a mailer that delivers it is `features.guestMail` in `/api/about`: whether
   * the box takes an address with a reply and writes to the guests who gave one. No route reads it yet (PR 1).
   */
  readonly guestMails: boolean
  /** `HOST_FEEDBACK=on` (spec 43, ADR 0025): off, every route of the hosts' feedback but `GET /api/me/feedback` answers `404 feature.unavailable`. */
  readonly hostFeedback: boolean
  /**
   * How a new event gets its address (P4-09 / D-14): `custom` is `ALLOW_CUSTOM_SLUGS`, `suffix` is
   * `EVENT_SLUG_SUFFIX`. Read by one place, `/api/about`, which publishes them as `features.customSlugs`
   * and `features.slugSuffix` so the creation form neither offers a field the server refuses nor previews
   * an address it will not give. The create use case holds its own copy from the same configuration.
   */
  readonly eventSlugs: { readonly custom: boolean; readonly suffix: SlugSuffixMode }
  /**
   * What `provisionClientOwner` gives a client whose operator named no ceiling (`NEW_CLIENT_*`,
   * G2-18). Read by one route, `GET /api/site/client-defaults`, which shows it to the operator's
   * console as the form's starting values; the use case holds its own copy from the same
   * configuration, so what the form shows is what a blank form provisions. No ceiling at all
   * on a box that set none.
   */
  readonly newClientCeilings: NewClientDefaults
  /**
   * The operator's second factor (G2-13 / P3-15). Read by `buildServer` and the authorization
   * middleware, and by nothing that can be talked into widening it: turning `requiredForOperators`
   * on only ever refuses more.
   */
  readonly secondFactor: {
    /** `MFA_ENCRYPTION_KEY` is set: an operator can enrol, and a code can be checked. */
    readonly available: boolean
    /** `REQUIRE_OPERATOR_2FA`: `/api/site/*` answers 403 until the session has passed one. */
    readonly requiredForOperators: boolean
  }
  /**
   * What the free-disk-space guard checks (G3-06 / P4-10) — deliberately not "the
   * database path" by name, so a route cannot quietly start depending on where the
   * database lives. `src/main/container.ts` resolves the actual directories; this layer
   * only sees opaque paths to hand the guard, the same arrangement `clips.uploadTempDir`
   * already uses for a path this layer needs but should not derive itself.
   */
  readonly storage: {
    readonly minFreeDiskBytes: number
    readonly diskSpacePaths: readonly string[]
  }
  readonly uploads: {
    readonly maxBytes: number
    readonly maxFiles: number
    /** See `AppConfig.uploads.maxConcurrentRequests` in `env.ts` (G3-06 / P4-10). */
    readonly maxConcurrentRequests: number
    /** How many of those one event may hold (review S2). */
    readonly maxConcurrentRequestsPerEvent: number
    /** The clip route's own bucket: a clip in flight never takes a photograph's slot. */
    readonly maxConcurrentClipRequests: number
    /** How many of the clip slots one event may hold. */
    readonly maxConcurrentClipRequestsPerEvent: number
    /**
     * See `AppConfig.uploads.maxQueuedPhotoRequests`: how many photograph requests may wait at the gate
     * before a new upload is refused at admission. **Required**: a composition that forgets it must not
     * compile, since an absent bound would be no bound.
     */
    readonly maxQueuedPhotoRequests: number
    /** How long an upload body has to arrive in full, in milliseconds (review S2). */
    readonly bodyTimeoutMs: number
  }
  /**
   * The clip half, deliberately separate from `uploads`.
   *
   * `guestRoutes.ts` derives the heap a single photo request may hold from
   * `uploads.maxBytes`, and `compose.yaml`'s memory limit was reasoned against that
   * number — so a clip's much larger ceiling cannot share the field without silently
   * raising one somebody else calculated.
   */
  readonly clips: {
    readonly maxBytes: number
    /**
     * `MAX_CLIP_SECONDS`, in seconds.
     *
     * Enforced by the domain rather than here — `ClipDuration.create` refuses a longer
     * source — so the only thing the HTTP layer does with it is **tell the guest**, in
     * `PublicEventDto`. That is worth the field: a phone can read a recording's duration
     * before it sends it, and a refusal that arrives before eighty megabytes do is the
     * difference between a guest filming a shorter one and a guest giving up.
     */
    readonly maxSeconds: number
    /**
     * Whether this box has a video encoder at all, decided once at boot.
     *
     * Here for the same reason `maxSeconds` is: the HTTP layer enforces nothing with it
     * — `uploadClip` does — and only **tells the guest**, through `PublicEventDto`. That
     * is worth the field, because the refusal it prevents costs a full upload.
     */
    readonly supported: boolean
    /** Where multer writes a clip before it is staged. Under `MEDIA_ROOT`. */
    readonly uploadTempDir: string
  }
  /**
   * The voice half (spec 25), separate from `uploads` and `clips` for the reason `clips` is: a
   * recording has its own ceiling (4 MB) and goes to disk through its own multer, and a number
   * somebody else calculated is never raised by sharing the field.
   */
  readonly voice: {
    /** `MAX_VOICE_BYTES`: what one upload may weigh, enforced by multer. */
    readonly maxBytes: number
    /** Where multer writes a recording before it is staged. Under `MEDIA_ROOT`, like a clip's. */
    readonly uploadTempDir: string
  }
  readonly rateLimits: {
    /** Photos and clips together, per **guest** and event, after `requireGuest`. */
    readonly uploadPerMinute: number
    /** The flood ceiling per client address and event, ahead of `requireGuest`. */
    readonly uploadPerIpPerMinute: number
    readonly joinPerMinute: number
    readonly loginPerMinute: number
    /** Per **guest** and event, after `requireGuest`. */
    readonly reactionPerMinute: number
    /** The flood ceiling per client address and event, ahead of `requireGuest`. */
    readonly reactionPerIpPerMinute: number
    /** Every other guest-token write, per client **and** event, one bucket (HTTP-H-01). */
    readonly guestWritePerMinute: number
    /** The shared gallery's pages, per client (roadmap §4.1). */
    readonly galleryPerMinute: number
    /** Its bytes: thumbnails, downloads, the archive. Per client. */
    readonly galleryMediaPerMinute: number
    /** The public page of a guest invitation (spec 29), per client address. */
    readonly guestInvitePerMinute: number
    /** Writes to the guests' replies (spec 30), per client address; a second bucket per invitation. */
    readonly guestRsvpWritePerMinute: number
    /** Failed password attempts per client, per fifteen minutes. */
    readonly galleryUnlockPerClient: number
    /** Failed password attempts per link, from everybody, per fifteen minutes. */
    readonly galleryUnlockPerLink: number
    /** Per **account**, per hour — `eventCreationLimiter` keys on who is signed in, not on an address (P4-09 / D-14). */
    readonly eventCreationPerHour: number
    /** Per **account**, per hour: the invitations a host sends. */
    readonly invitationsPerHour: number
    /** Per **account**, per hour: venue photographs uploaded. */
    readonly venuePhotosPerHour: number
    /** Per **account**, per hour: photo-book requests, whatever the answer. */
    readonly bookRequestsPerHour: number
    /** Per **account**, per hour: event logos uploaded. */
    readonly logosPerHour: number
  }
  /** `middleware/accessLog.ts` (docs/SECURITY.md, P4-06): route pattern, status, duration. */
  readonly accessLog: AccessLogOptions
  /**
   * The SSE channel's own backpressure: concurrency, not a rate. See
   * `streamConnectionLimiter` and `AppConfig.realtime`.
   */
  readonly realtime: {
    readonly maxStreamsPerClient: number
    readonly maxStreamsTotal: number
  }
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace -- how Express is extended
  namespace Express {
    interface Request {
      /**
       * Present on every request from the first middleware onwards. Typed as
       * non-optional deliberately: a handler that reads it before the context
       * middleware ran is a wiring bug, and making it optional would push a `?.` into
       * every handler to hide that.
       */
      context: RequestContext
    }
  }
}

/**
 * The session payload. Kept minimal: a user id, and nothing worth stealing.
 *
 * Deliberately **not** where `mustChangePassword` lives, even though the login response
 * carries one and this is the obvious place to cache it. A value written here at login
 * and never re-read from storage is exactly the staleness `requirePasswordCurrent`
 * exists to close: the account that chooses a password from a borrowed laptop would stay
 * gated everywhere else for as long as its other tab's cookie kept saying so, and an
 * account somebody re-flagged after login would never be caught by a cookie minted
 * before that happened. `middleware/authz.ts`'s `resolveAuthState` reads it fresh from
 * `UserRepository.authStateFor` on every request instead (P3-03).
 */
export interface SessionPayload {
  userId?: string
  email?: string
  /**
   * When the person **signed in**, in epoch milliseconds, written once at login and carried
   * unchanged across every renewal of the session id.
   *
   * The one thing `rolling: true` cannot tell you. The cookie's `maxAge` is an *idle*
   * timeout, and the store pushes `expires_at` forward on every request, so a session that
   * keeps being used never expires — which is what made "a disabled host's session lasts 12
   * hours" wrong in the reassuring direction. `enforceSessionAge` compares this against the
   * clock and ends the session once, whatever the idle timer says.
   *
   * **Never refreshed by a renewal.** A password change and "sign out everywhere" put a new
   * session id in place of the caller's, and if that restarted this clock then a stolen
   * cookie could call `revoke-others` once every six days and never reach the cap. They
   * renew {@link SessionPayload.renewedAt} instead.
   *
   * Written at login rather than derived from the row because the row's `expires_at` is
   * the idle deadline: the two are different questions and one column cannot answer both.
   */
  issuedAt?: number
  /**
   * When this session **id** was minted, in epoch milliseconds: the login, or the last time a
   * credentials change replaced the id and kept the person signed in.
   *
   * This — not {@link SessionPayload.issuedAt} — is what the credentials epoch is compared
   * against (`users.credentials_changed_at`), because the epoch asks "was this id minted
   * before the credentials changed?" and the answer for the session a password change
   * replaces itself with has to be no. Absent on a session written before the epoch existed,
   * which falls back to `issuedAt`: for that session the two were always the same instant.
   */
  renewedAt?: number
  /**
   * When this session passed the second factor, in epoch milliseconds: written by the second
   * step of a sign-in, by an enrolment that was just proven and by nothing else, and carried over
   * a renewal of the session id (a password change does not make the person less who they are).
   * Absent means the session has not — which is what `requireSecondFactor` refuses on a box that
   * requires one. Dropped when the factor is removed.
   */
  secondFactorAt?: number
  /**
   * When the session last confirmed a password and a code together (`POST /api/auth/step-up`),
   * in epoch milliseconds. Fresh for five minutes (`requireStepUp`). **Not** carried across a
   * renewal: a new session id starts with nothing confirmed.
   */
  stepUpAt?: number
  /**
   * A sign-in that has passed the password and not the second factor. It has **no `userId`**,
   * on purpose: `attachUser` and `enforceSessionAge` key on that field, so a session in this
   * state is anonymous to every gate and reaches no route but `POST /api/auth/login/2fa`.
   */
  pendingSecondFactor?: PendingSecondFactor
}

export interface PendingSecondFactor {
  readonly userId: string
  readonly email: string
  readonly displayName: string | null
  readonly mustChangePassword: boolean
  /** When the password was verified: the clock of the five minutes, and of the credentials check. */
  readonly startedAt: number
}
