import type { Request, RequestHandler } from 'express'
import {
  can,
  canModerate,
  minimumRoleFor,
  type EventCapability,
} from '../../../domain/events/eventRole'
import { STEP_UP_LIFETIME_MS, isStampFresh } from '../../../domain/users/secondFactor'
import { canOperateSite } from '../../../domain/users/siteRole'
import { DomainError } from '../../../domain/shared/errors'
import { Slug } from '../../../domain/shared/slug'
import { asUserId, type EventId } from '../../../domain/shared/ids'
import { INACTIVE_AUTH_STATE, type AuthState } from '../../../application/ports/userRepository'
import { asyncHandler } from './asyncHandler'
import { sendError } from '../presenters/send'
import type { GuestPrincipal, HttpDeps, SessionPayload, UserPrincipal } from '../types'

/**
 * Authorization, resolved against **the event in the URL**.
 *
 * `requireCapability('moderate')` means "a member of this event who may moderate", never "is logged in".
 * That distinction is the whole point: 1.0 had one `isAuthenticated` check plus a
 * `partyId` column on the user row, so every authenticated user was implicitly
 * authorized for their one party, and cross-event access was prevented only by the
 * accident that the query happened to filter on the session's own `partyId`.
 *
 * A route with no explicit decision from this file is a review blocker.
 *
 * ## Two authorities, and no ladder between them
 *
 * There is now a second question this file answers — `requireOperator`, "does this
 * account run the box" (docs/ROADMAP.md §10.1) — and the two are answered from different
 * tables and never consulted together. `requireCapability` does not read a site role, by
 * construction rather than by omission: an operator who is not a member of an event is
 * refused exactly as a stranger is, and an operator who is a moderator of one is refused
 * an owner's route exactly as any moderator is. That is the whole point of the item. An
 * operator who could accidentally moderate a client's photographs would be worse than one
 * who could not help at all, so looking at a client's evening is a separate, announced,
 * time-boxed and logged capability (§10.6) that does not exist yet.
 *
 * `authz.test.ts` holds both halves, including a call-log assertion that a `requireCapability`
 * request never so much as asks what the caller's site role is.
 */

/**
 * How long a host session may live from the moment it was established, however busy it
 * has been.
 *
 * Seven days, and the number is chosen so that it **can never fire during an event**.
 * The control that acts on the laptop somebody walked away from is the idle timeout —
 * 12 h, `rolling: true` — and a shorter absolute cap would buy very little against it
 * while guaranteeing that a host who signed in for Friday's setup is logged out in the
 * middle of Saturday evening. A wedding weekend is the longest thing this product is
 * used for; a week clears it and still makes "indefinitely" false.
 *
 * Because it is written into the session at login and never refreshed — not by a password
 * change or "sign out everywhere" either, which renew `renewedAt` and carry this one over —
 * it is also the only backstop that does not depend on anybody remembering to check
 * something: a session nothing else refuses still ends.
 */
export const ABSOLUTE_SESSION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000

/**
 * Ends a session that has been alive too long, or that was issued before the account's
 * credentials last changed — whatever it has been doing.
 *
 * **The cap.** This is what `docs/SECURITY.md` §2 and §6 described and the code did not
 * have. `rolling: true` plus a 12 h cookie is an *idle* timeout, and
 * `sqliteSessionStore.touch` pushes `expires_at` forward on every single request, so a
 * session that keeps being used never expired at all. The window was not twelve hours; it
 * had no end.
 *
 * **The epoch** (G2-08 / P3-09). The `sessions` table has no `user_id`, so "every session of
 * this account" is not something the store can end. The account says instead *when* its
 * credentials last changed (`users.credentials_changed_at`: a new password, a reset,
 * "sign out everywhere", a switch-off) and a session whose id was minted **before** that
 * instant is refused here, exactly as one past the cap is. "Minted" is `renewedAt` when the
 * session has one and `issuedAt` when it does not: the cap is about the *person's* sign-in
 * and the epoch about the *id*, which are the same instant until a renewal separates them. `<` and not `<=`: the session a password
 * change replaces itself with is stamped with the very instant of the change, and must
 * survive it.
 *
 * The epoch costs the one account read every authenticated request already makes
 * (`authStateFor`): the answer is parked on `req.context.authState`, where
 * `resolveAuthState` finds it, so the gates behind this one do not ask again.
 *
 * A session with **no** `issuedAt` is treated as expired rather than as fresh. Sessions
 * written before this middleware existed have none, so the first request each of them
 * makes after an upgrade ends it and the host signs in again — once. Fresh is the
 * dangerous default here and absent is exactly the case that used to be unbounded.
 *
 * Mounted ahead of `attachUser`, so by the time identity is resolved there is no session
 * left to resolve and every downstream gate answers its own ordinary refusal. It does
 * nothing at all to an anonymous request: the wall, the join page and a guest's upload
 * carry no `userId`, and ageing a session nobody signed into would only churn rows.
 */
export const enforceSessionAge = (deps: HttpDeps): RequestHandler =>
  asyncHandler(async (req, _res, next) => {
    const session = (req.session ?? {}) as SessionPayload
    if (typeof session.userId !== 'string') {
      next()
      return
    }

    const issuedAt = session.issuedAt
    const now = deps.clock.now().getTime()
    // A stamp in the future is expired, not fresh — the same rule the guest token takes
    // on a negative age, and for a stronger reason here: the server wrote this value, so
    // a session claiming to start later than now is a box whose clock moved (an appliance
    // with no RTC, corrected by NTP after boot), and the skew would be added to the cap.
    const withinCap =
      typeof issuedAt === 'number' &&
      Number.isFinite(issuedAt) &&
      issuedAt <= now &&
      now - issuedAt < ABSOLUTE_SESSION_LIFETIME_MS

    if (
      withinCap &&
      !(await issuedBeforeCredentialsChanged(
        deps,
        req,
        session.userId,
        // The id's own age, which a renewal resets and the cap above deliberately does not.
        typeof session.renewedAt === 'number' ? session.renewedAt : issuedAt,
      ))
    ) {
      next()
      return
    }

    await discardSession(req)
    next()
  })

/**
 * Whether the account changed its credentials after this session was issued. When it did
 * not, the account's state is parked on the request for the gates behind.
 */
const issuedBeforeCredentialsChanged = async (
  deps: Pick<HttpDeps, 'users'>,
  req: Request,
  userId: string,
  issuedAt: number,
): Promise<boolean> => {
  const state = await deps.users.authStateFor(asUserId(userId))
  const epoch = state.credentialsChangedAt
  const revoked = epoch !== null && issuedAt < epoch.getTime()
  if (!revoked) req.context.authState = state
  return revoked
}

/**
 * The row goes, not just the principal: leaving it would let the same cookie keep being
 * touched forward by the store for as long as anything used it, which is the behaviour
 * this middleware exists to end.
 *
 * `regenerate` rather than `destroy`, and the difference is load-bearing.
 * `Session.destroy` does `delete req.session` before it calls the store, so every handler
 * downstream would meet `req.session === undefined` — which `attachUser` survives and
 * `authRoutes` does not: `regenerateSession(req.session)` on the login and
 * `destroySession(req.session)` on the logout both dereference it, so the request that
 * tripped the cap answered **500** on exactly the two routes a host reaches when their
 * session has just ended. `regenerate` destroys the same row and leaves a fresh empty
 * session in its place, so there is no hole to step in: the old row is gone,
 * `saveUninitialized: false` means the empty one is never written, and the login that
 * follows regenerates again and writes its own.
 *
 * A store that cannot delete is logged and not thrown. The session on this request is
 * empty either way, so every gate below refuses it — answering 500 instead would turn a
 * read-only disk into an outage for a refusal that has already happened, and the next
 * request tries again anyway.
 */
const discardSession = (req: Request): Promise<void> =>
  new Promise((resolve) => {
    req.session.regenerate((error: unknown) => {
      if (error) {
        req.context.logger.warn('an expired session could not be discarded', {
          error: error instanceof Error ? error.message : String(error),
        })
      }
      resolve()
    })
  })

/**
 * Reads the session cookie into a principal. Establishes identity, not permission —
 * and not the account's credential state either, which is what {@link resolveAuthState}
 * is for. A principal here says only *who*; `mustChangePassword` used to live on it,
 * read from the session the login wrote, and that was the bug P3-03 closes: a cookie is
 * exactly the wrong place to ask whether a password is still provisional; it was true
 * once, when the login happened, and a request needs the truth right now.
 */
export const attachUser = (): RequestHandler => (req, _res, next) => {
  const session = (req.session ?? {}) as SessionPayload
  if (typeof session.userId === 'string' && typeof session.email === 'string') {
    const user: UserPrincipal = {
      kind: 'user',
      userId: asUserId(session.userId),
      email: session.email,
    }
    req.context.user = user
  }
  next()
}

/**
 * The signed-in principal's credential state, read from storage once and cached on the
 * request — never from the session.
 *
 * Every caller of this file that needs to know whether an account may act, or whether it
 * must change its password, goes through here rather than calling
 * `UserRepository.authStateFor` on its own: `requirePasswordCurrent` resolves it first on
 * every `/api` request carrying a principal, and `requireUser` and `GET /api/auth/me`
 * reuse the same answer. Memoized on `req.context.authState` rather than on a module-level
 * map, which would leak across requests and serve one caller's answer to the next.
 *
 * Exported so `routes/authRoutes.ts`'s `GET /api/auth/me` — the one handler outside this
 * file that needs the fact rather than the refusal — can ask the same question the same
 * way, instead of growing its own second read of `authStateFor`.
 */
export const resolveAuthState = async (
  deps: Pick<HttpDeps, 'users'>,
  req: Request,
): Promise<AuthState> => {
  if (req.context.authState !== undefined) return req.context.authState

  const user = req.context.user
  if (user === undefined) return INACTIVE_AUTH_STATE

  const state = await deps.users.authStateFor(user.userId)
  req.context.authState = state
  return state
}

/**
 * Any authenticated user **whose account is still switched on**, for the routes that are
 * not event-scoped (`GET`/`POST /api/events`, `POST /api/auth/password`).
 *
 * The account read is the point, and it is the same read the other two gates make: an
 * authority is resolved from storage on the request that uses it, never from what the
 * session said at login. These routes ask nothing about an event, so `roleFor` — which
 * is where a disabled account loses its authority everywhere else — is never consulted
 * on them, and without this a host disabled at 19:00 went on creating events from the
 * tab they already had open.
 *
 * The refusal is `401 auth.required`, byte for byte what a caller with no session at all
 * gets. Two reasons: there is nothing here worth distinguishing — the account may not
 * act, and why is its owner's business, not the browser's — and 401 is the answer the
 * admin console already knows how to handle, so a disabled host is returned to the login
 * form rather than left on a console where everything fails. The login then refuses
 * them with the same `auth.invalidCredentials` an unknown address gets.
 */
export const requireUser = (deps: HttpDeps): RequestHandler =>
  asyncHandler(async (req, res, next) => {
    const user = req.context.user
    if (!user) {
      sendError(res, DomainError.unauthenticated('auth.required'))
      return
    }

    const state = await resolveAuthState(deps, req)
    if (!state.active) {
      sendError(res, DomainError.unauthenticated('auth.required'))
      return
    }

    next()
  })

/** The code {@link requirePasswordCurrent} refuses with. Exported so the sweep in
 * `authz.test.ts` can assert against the same literal rather than a copy of it. */
export const PASSWORD_CHANGE_REQUIRED_CODE = 'auth.passwordChangeRequired'

/**
 * The three routes a signed-in account may still reach while it must change its
 * password, each with the reason it is safe to let through. Every other `/api` route is
 * refused by {@link requirePasswordCurrent} — see its own doc comment.
 *
 * Exported so `authz.test.ts`'s sweep reads the production list rather than a second copy
 * of it: the two drifting apart is exactly how an exemption rots, which is the failure
 * every list like this one in `routes/siteOperatorScope.test.ts` is built to resist.
 *
 * Written against the path a request actually carries once Express has stripped this
 * middleware's own `/api` mount (`req.path`), reassembled with `req.baseUrl` so the key
 * reads the same way `siteOperatorScope.test.ts`'s own exemption lists do: the full path,
 * lower-cased, with slashes collapsed — the same case- and double-slash normalisation
 * that file's `inSiteNamespace` applies, **and** a trailing slash besides, which that
 * file does not need to collapse and this one does ({@link normalizedApiPath}'s own
 * comment says why). A request that reached this far already matches whatever a
 * downstream router will match — case and a trailing slash (`strict routing` is off), and
 * on Express 4 double slashes too — so refusing to normalise them here would make the
 * exemption narrower than the route it names. Express 5 hands a double slash to no route
 * at all (`GET /api//auth/me` is a 404), so collapsing it here is now only generous: it
 * exempts a request that then meets `apiNotFound`, never one that reaches another route.
 */
export const PASSWORD_CHANGE_EXEMPT: Readonly<Record<string, string>> = {
  'get /api/auth/me':
    'the one read that tells the client there is a flag to act on at all — ' +
    'refusing it would leave a stuck session with no way to learn why',
  'post /api/auth/password':
    'the only door out: choosing a password is what clears the flag, and a route that ' +
    'cannot be reached while the flag is set could never clear it',
  'post /api/auth/logout':
    'leaving is never refused, whatever state the account is in — the gate exists to ' +
    'narrow what a stuck session can do, not to trap it signed in',
}

/**
 * Collapses repeated slashes and case the way the sibling exemption lists in
 * `routes/siteOperatorScope.test.ts` do, **and** a trailing slash on top of that —
 * which those lists do not need to, because they place a route by its mount rather
 * than by a literal key a request's own path has to match byte for byte.
 *
 * `server.ts` sets `strict routing: false` ("two events differing only by a trailing
 * slash would otherwise be two cache entries"), so `GET /api/auth/me/` reaches the exact
 * same handler `GET /api/auth/me` does. A lookup that did not collapse the slash would
 * refuse the trailing-slash spelling of an exempt route with `auth.passwordChangeRequired`
 * — trapping a flagged account out of the one screen that lets it stop being flagged,
 * on a request shape the server answers identically otherwise.
 */
const normalizedApiPath = (req: Request): string => {
  const collapsed = `${req.baseUrl}${req.path}`.replace(/\/{2,}/g, '/').toLowerCase()
  return collapsed.length > 1 ? collapsed.replace(/\/+$/, '') : collapsed
}

const isExemptFromPasswordGate = (req: Request): boolean =>
  PASSWORD_CHANGE_EXEMPT[`${req.method.toLowerCase()} ${normalizedApiPath(req)}`] !== undefined

/**
 * The server-side half of `mustChangePassword` (roadmap, P3-03). Until this existed, the
 * flag was enforced only by `web/src/features/auth/MustChangePasswordGate.tsx` — a
 * client-side redirect, which is a courtesy to a browser that is already cooperating and
 * not a refusal to one that is not. An invited moderator holding the session a host just
 * read out to them could call any event-scoped route directly, the gate's redirect
 * notwithstanding.
 *
 * Mounted on `/api`, directly ahead of `requireCsrfToken` (`server.ts`): after identity
 * is resolved, so there is a principal to ask about, and before every router, so no route
 * can be reached without the question being asked first — the same position
 * `requireCsrfToken` itself holds for the same reason.
 *
 * Three things keep this from becoming the fourth authorization decision a route has to
 * agree with:
 *
 * 1. **An anonymous or guest request is untouched.** `mustChangePassword` is a fact about
 *    a signed-in account; a request carrying no `req.context.user` has nothing this gate
 *    is about, and passes straight through to whatever `requireGuest` or
 *    `resolvePublicEvent` decides.
 * 2. **An inactive account is untouched too**, and deliberately so: refusing it here
 *    with `auth.passwordChangeRequired` would be a second, inconsistent answer to the
 *    question `requireUser`, `requireCapability` and `requireOperator` already answer for a
 *    disabled or deleted account — 401 or 404, never this code. Letting it through to
 *    them is what keeps "the account may not act at all" one answer instead of two.
 * 3. **The flag itself is read from storage on every request** (`resolveAuthState`,
 *    which this is the first thing on the request to call, so it is also what decides
 *    the one query every other caller this request makes reuses) — never from the
 *    session, which is the source-of-truth rule P3-03 exists to state. A session copy
 *    would still say `false` for an account flagged after it signed in, and would still
 *    say `true` for one that cleared the flag from a different tab.
 */
export const requirePasswordCurrent = (deps: HttpDeps): RequestHandler =>
  asyncHandler(async (req, res, next) => {
    if (req.context.user === undefined) {
      next()
      return
    }

    const state = await resolveAuthState(deps, req)
    if (!state.active) {
      next()
      return
    }

    if (state.mustChangePassword && !isExemptFromPasswordGate(req)) {
      sendError(res, DomainError.forbidden(PASSWORD_CHANGE_REQUIRED_CODE))
      return
    }

    next()
  })

/** A route guard that says which capability it asks: the sweep reads it off the mounted route. */
export type CapabilityHandler = RequestHandler & { readonly capability: EventCapability }

/**
 * Resolves `:eventSlug` and the caller's role in it, then checks the capability.
 *
 * Ordering matters. A caller with no session gets 401 before the event is looked up, so
 * an unauthenticated request cannot be used to discover which slugs exist. A caller
 * with a session but no membership gets **404**, not 403: a 403 would confirm the event
 * exists and turn the endpoint into an enumeration oracle for other people's events.
 *
 * `deps.memberships.roleFor` is the **only** authority consulted, and that is a rule
 * rather than an accident: an account's site role is not read here, not ranked against an
 * event role, and not used as a fallback when the membership is missing. An operator
 * asking about a client's event is a caller with no membership, and gets the 404 anybody
 * else gets.
 *
 * That one read also answers "has this account been switched off", because `roleFor`
 * itself does — the port says so, and both implementations run the contract case that
 * pins it. It is deliberately not a second check here: sixteen use cases ask the same
 * question for themselves, `registerModerator` among them, and a rule written in this
 * middleware would have been a rule those sixteen did not have.
 */
export const requireCapability = (
  capability: EventCapability,
  deps: HttpDeps,
): CapabilityHandler => {
  const handler = asyncHandler(async (req, res, next) => {
    const user = req.context.user
    if (!user) {
      sendError(res, DomainError.unauthenticated('auth.required'))
      return
    }

    const slug = Slug.create(req.params['eventSlug'])
    if (!slug.ok) {
      sendError(res, DomainError.notFound('event.notFound'))
      return
    }

    const event = await deps.events.findBySlug(slug.value)
    if (!event) {
      sendError(res, DomainError.notFound('event.notFound'))
      return
    }

    // Taken down by the operator (launch review S5): an event that is not there, to its members too.
    if (event.isTakenDown()) {
      sendError(res, DomainError.notFound('event.notFound'))
      return
    }

    const role = await deps.memberships.roleFor(event.id, user.userId)
    if (role === null) {
      sendError(res, DomainError.notFound('event.notFound'))
      return
    }

    if (!can(role, capability)) {
      // The caller is genuinely in scope for this event but lacks the capability, so 403 is
      // honest here and reveals nothing they did not already know. `required` names the lowest role
      // that holds it (`cohost` for `manageEvent`, `owner` for the owner-only ones).
      sendError(
        res,
        DomainError.forbidden('auth.forbidden', { required: minimumRoleFor(capability) }),
      )
      return
    }

    // A suspended client's members read and may not write (roadmap §10.7; G2-14), and that
    // is **not asked here**: it used to be a test on the verb, which made it a rule no use case
    // knew. `requireWritable` (usecases/shared/eventRole.ts) is asked by every host-side
    // write use case, after the role, and `suspension.container.test.ts` sweeps every
    // non-GET route of a frozen event. What stays here is the order that makes it safe to
    // say: the stranger has already been answered `404` above, and the member lacking the
    // role `403 auth.forbidden`, before any use case is reached.
    req.context.event = event
    req.context.role = role
    next()
  })
  // Declared on the handler, so a test can read what every mounted route asks (`eventRoleMatrix`): a
  // route with no tag is a route nobody decided about.
  return Object.assign(handler, { capability })
}

/**
 * The box, not an event: "does this account operate this instance?"
 *
 * The site-level twin of `requireCapability`, and deliberately not a rung above it. It grants
 * an operator's own surface — the console, clients, invitations, ceilings, as those items
 * land — and **nothing inside anybody's event**. No handler behind this middleware may
 * read a photograph or moderate a queue; that is §10.6's job, with the time-box, the
 * announcement and the audit trail that make it acceptable.
 *
 * The role is read from storage on every request rather than carried in the session.
 * `SessionPayload` holds an identity and nothing worth stealing, and a capability copied
 * into a cookie at login is one that survives the account being switched off — which is
 * exactly the account this gate exists to be careful about.
 *
 * 403 rather than 404 on refusal, and 403 for every kind of refusal. An operator's
 * surface is not an event and reveals nothing about which events exist, so there is no
 * enumeration oracle to protect here; an account that is not an operator, one that was
 * disabled and one whose row is gone are told the same thing, which is what
 * `siteRoleFor` already collapses them into.
 */
export const requireOperator = (deps: HttpDeps): RequestHandler =>
  asyncHandler(async (req, res, next) => {
    const user = req.context.user
    if (!user) {
      sendError(res, DomainError.unauthenticated('auth.required'))
      return
    }

    const siteRole = await deps.users.siteRoleFor(user.userId)
    if (!canOperateSite(siteRole)) {
      sendError(res, DomainError.forbidden('auth.forbidden', { required: 'operator' }))
      return
    }

    next()
  })

/** The code {@link requireSecondFactor} refuses with. Exported for the tests that assert it. */
export const SECOND_FACTOR_REQUIRED_CODE = 'auth.secondFactorRequired'

/** The code {@link requireStepUp} refuses with. */
export const STEP_UP_REQUIRED_CODE = 'auth.stepUpRequired'

/**
 * The second half of the operator's gate (G2-13 / P3-15): on a box with
 * `REQUIRE_OPERATOR_2FA`, a session that has not passed the second factor reaches nothing
 * under `/api/site`.
 *
 * **Mounted after `requireOperator`, never before it** (`siteRoutes.ts`), so the two refusals
 * keep their meanings. An account that does not operate the box is told `auth.forbidden` and
 * nothing about second factors — what the gate asks of operators is not something a stranger
 * should learn — and an operator who has not passed the factor is told so, which is what the
 * console routes on to send them to the enrolment or the code prompt.
 *
 * ## What it reads, and why that is enough
 *
 * The session's `secondFactorAt`, a stamp the server wrote into a server-side store and that
 * only a passed second step (or a confirmed enrolment) writes. A cookie cannot carry it and a
 * client cannot supply it. It is *not* re-derived from storage on every request, which is the
 * rule `requireOperator` follows for the role, and the difference is deliberate: a role is
 * something an administrator changes under a live session, while "this session proved a factor"
 * is a fact about the session itself. What changes under it — the factor being removed, the
 * password being reset — raises the credentials epoch, and `enforceSessionAge` ends the
 * session before this runs.
 *
 * A stamp in the future is no stamp (`isStampFresh`), and one older than the session cap
 * cannot exist, because the session would be gone. Off, the gate does nothing at all and
 * does not read the session: a self-hosted box is exactly what it was.
 */
export const requireSecondFactor =
  (deps: HttpDeps): RequestHandler =>
  (req, res, next) => {
    if (!deps.config.secondFactor.requiredForOperators) {
      next()
      return
    }

    const session = (req.session ?? {}) as SessionPayload
    const now = deps.clock.now().getTime()
    if (!isStampFresh(session.secondFactorAt, now, ABSOLUTE_SESSION_LIFETIME_MS)) {
      sendError(res, DomainError.forbidden(SECOND_FACTOR_REQUIRED_CODE))
      return
    }
    next()
  }

/**
 * A confirmation of the person at the keyboard, for the actions that cannot be taken back
 * (G2-13 / P3-15): `POST /api/auth/step-up` stamps the session with the password and a fresh
 * code, and this lets a request through for five minutes after.
 *
 * Declared per route, like `requireCapability`, and not on a router: which actions are sensitive is
 * a decision about each one (offboarding a client, suspending it, changing a ceiling, removing
 * a second factor), and the operator routes that follow put it where it belongs. It reads the
 * stamp and nothing else, so it is the same answer on every route that carries it.
 *
 * `403 auth.stepUpRequired` rather than 401: the person is who the session says, and is told
 * to prove it again, which the console answers with a prompt rather than a sign-in page.
 */
export const requireStepUp =
  (deps: Pick<HttpDeps, 'clock'>): RequestHandler =>
  (req, res, next) => {
    const session = (req.session ?? {}) as SessionPayload
    if (!isStampFresh(session.stepUpAt, deps.clock.now().getTime(), STEP_UP_LIFETIME_MS)) {
      sendError(res, DomainError.forbidden(STEP_UP_REQUIRED_CODE))
      return
    }
    next()
  }

/**
 * Resolves the guest device token against the event in the URL, by asking `authenticateGuest`.
 *
 * The rules live in that use case and nowhere else — the token verifies, **its event matches the
 * event in the path** (the cross-event attack, with named tests at rings 2, 4 and 6), the guest
 * row still exists and is not revoked (which is what makes a signed stateless token revocable at
 * all), a suspended client's event is the same 404 as an unknown one — and so does stamping the
 * guest as seen, which the host's "who is here now" count reads. This is the cookie in and the
 * principal out. It kept its own copy of those rules for a while, the use case was never called,
 * and the copy dropped the stamp.
 *
 * It deliberately does NOT check the event's lifecycle, and the use case does not either.
 * Identity and permission are not the same question as "may this action happen now": a guest at a
 * closed event can still view their own photos, and only the use cases that write (an upload, a
 * rename) know that they need `acceptsUploads()`. Putting the lifecycle check here would either block reads that should work,
 * or duplicate a rule the use case has to enforce anyway.
 */
export const requireGuest = (
  { authenticateGuest }: Pick<HttpDeps, 'authenticateGuest'>,
  options: { readonly allowRevoked?: boolean; readonly allowTest?: boolean } = {},
): RequestHandler =>
  asyncHandler(async (req, res, next) => {
    // The rehearsal's upload names itself with its header: its guest holds its own cookie. Anything else is
    // a real guest's and reads `es_guest` alone.
    const rehearsing = options.allowTest === true && req.get('x-test-token') !== undefined
    const token = (rehearsing ? testGuestTokenOf(req) : undefined) ?? guestTokenOf(req)
    if (token === undefined) {
      sendError(res, DomainError.unauthenticated('auth.required'))
      return
    }

    const authenticated = await authenticateGuest({
      token,
      eventSlug: req.params['eventSlug'],
      ...(options.allowRevoked === true ? { allowRevoked: true } : {}),
      ...(options.allowTest === true ? { allowTest: true } : {}),
    })
    if (!authenticated.ok) {
      sendError(res, authenticated.error)
      return
    }

    const { guest, event } = authenticated.value
    const principal: GuestPrincipal = { kind: 'guest', guest, eventId: event.id }
    req.context.guest = principal
    req.context.event = event
    next()
  })

export const GUEST_COOKIE = 'es_guest'

/**
 * The rehearsal's guest's own cookie (spec 38). It never touches `es_guest`: a host's phone that is already a
 * real guest of a live event keeps that identity, and the rehearsal's token lives minutes, not a night. It is
 * read only where a test guest is allowed (the upload, with the rehearsal's header) and by the rehearsal's own
 * arrival; every other route reads `es_guest` alone, so this cookie is never a real guest.
 */
export const TEST_GUEST_COOKIE = 'es_guest_test'

export const testGuestTokenOf = (req: Request): string | undefined => {
  const raw: unknown = req.cookies?.[TEST_GUEST_COOKIE]
  return typeof raw === 'string' && raw.length > 0 ? raw : undefined
}

/**
 * The raw `es_guest` cookie, or `undefined` when the request carries none or an empty one.
 *
 * The one reader of that cookie outside the join: `requireGuest`, `deferToHostSurface` and the
 * media route all ask "did this request present a device token", and an empty value is the same
 * answer as an absent one (it is what a cleared or never-set cookie looks like on the wire). What
 * the token *means* is never decided here: it is untrusted until `GuestTokenService.verify`.
 */
export const guestTokenOf = (req: Request): string | undefined => {
  const raw: unknown = req.cookies?.[GUEST_COOKIE]
  return typeof raw === 'string' && raw.length > 0 ? raw : undefined
}

/**
 * For a path two principals share: hands the request to the next router, the host's, when
 * the caller is somebody that router owns - and otherwise lets the guest router answer.
 *
 * `DELETE /events/:eventSlug/photos/:photoId` is a guest taking back their own photo (section 3 of
 * docs/API.md) and a moderator deleting any photo (section 6). `requireGuest` answers 401 rather
 * than calling `next()`, so without a hand-off the second is a dead endpoint.
 *
 * **Membership first, the cookie second** (HTTP-M-02). A session that holds a moderator-level role
 * in the event of the path is the host's, whatever cookie it also carries: a host who scanned
 * their own QR code in the browser they moderate from is a guest of the event for thirty-six
 * hours, and answering that browser as the guest told a moderator deleting somebody else's photo
 * `403 photo.deleteForbidden`, and one holding another event's cookie `404 event.notFound`. The
 * media route makes the same choice ("the broader identity wins"). A caller with no such role is
 * dispatched on the cookie as before: with one, the guest router answers (a guest at somebody
 * else's event must not be sent into `requireCapability` and told 404); with none, this hands on, and
 * `requireCapability` answers a caller with neither credential `401 auth.required`.
 *
 * `next('router')` leaves the router rather than skipping a handler, the only way the next
 * `/api` router gets a chance to match. The role is read the way `requireCapability` reads it, from
 * `deps.memberships.roleFor`, and only for a request that carries a session.
 */
export const deferToHostSurface = (
  deps: Pick<HttpDeps, 'events' | 'memberships'>,
): RequestHandler =>
  asyncHandler(async (req, _res, next) => {
    const user = req.context.user
    const slug = Slug.create(req.params['eventSlug'])
    if (user !== undefined && slug.ok) {
      const event = await deps.events.findBySlug(slug.value)
      const role = event === null ? null : await deps.memberships.roleFor(event.id, user.userId)
      if (role !== null && canModerate(role)) {
        next('router')
        return
      }
    }

    if (guestTokenOf(req) === undefined) {
      next('router')
      return
    }
    next()
  })

/**
 * Whether a rehearsal is open for the event now (spec 38): a session that has not expired. A draft's wall,
 * its stream and its media are served in preparation mode only then; otherwise they are the same 404 as an
 * event that does not exist, so nobody can enumerate which slugs are drafts.
 */
export const rehearsalIsOpen = async (deps: HttpDeps, eventId: EventId): Promise<boolean> => {
  const session = (await deps.preparation?.findTestSession(eventId)) ?? null
  return session !== null && session.expiresAt.getTime() > deps.clock.now().getTime()
}

/**
 * Resolves the event for a public route (the wall, the join lookup) without requiring
 * any principal. Still refuses an event that does not serve its wall, so the public
 * read path cannot reach a draft or archived event at all.
 */
export const resolvePublicEvent = (
  deps: HttpDeps,
  options: {
    readonly suspended: 'hidden' | 'visible'
    /**
     * Also serve a draft, **in preparation mode** (spec 38): the wall, its stream and its media, for the
     * rehearsal. The use case behind decides what a draft shows (the rehearsal's photograph alone).
     */
    readonly preparation?: boolean
  } = { suspended: 'hidden' },
): RequestHandler =>
  asyncHandler(async (req, res, next) => {
    const slug = Slug.create(req.params['eventSlug'])
    if (!slug.ok) {
      sendError(res, DomainError.notFound('event.notFound'))
      return
    }
    const event = await deps.events.findBySlug(slug.value)
    // A suspended client's wall is the same 404 as an event that does not exist (G2-14). The one
    // route that is also a host's (the media of a photograph, which a moderation grid reads)
    // asks for `visible` and judges the viewer itself, because members may still read.
    // `servesPublicWall` is the one definition, asked again at every beat of an open stream. A
    // member may read through a suspension, so that route asks for the lifecycle alone.
    const served =
      event !== null &&
      ((options.suspended === 'visible' ? event.servesWall() : event.servesPublicWall()) ||
        (options.preparation === true &&
          event.servesWallPreparation() &&
          (await rehearsalIsOpen(deps, event.id))))
    if (!event || !served) {
      sendError(res, DomainError.notFound('event.notFound'))
      return
    }
    req.context.event = event
    next()
  })
