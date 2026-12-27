import { createHash } from 'node:crypto'
import rateLimit, { ipKeyGenerator, type RateLimitRequestHandler } from 'express-rate-limit'
import type { Request, RequestHandler, Response } from 'express'
import { DomainError } from '../../../domain/shared/errors'
import { JoinCode } from '../../../domain/shared/joinCode'
import { Slug } from '../../../domain/shared/slug'
import {
  SECOND_FACTOR_FAILURES_PER_ACCOUNT,
  SECOND_FACTOR_FAILURE_WINDOW_MS,
} from '../../../domain/users/secondFactor'
import { sendError, sendErrorAt } from '../presenters/send'
import type { SessionPayload } from '../types'
import { DOWNLOAD_STALL_MS, placesPerGuest, watchDownload, watchUpload } from './transferPace'

/**
 * Per-IP limits on the endpoints an outsider can reach.
 *
 * 1.0 had none, and `/api/upload` was fully public with the event name in a query
 * parameter, so a single script could fill the disk and create a directory per
 * request. The byte quota per event is the other half of that control; this half stops
 * the request volume.
 *
 * `trust proxy` must be set correctly for these to mean anything. Behind one reverse
 * proxy with it unset, every request appears to come from the proxy and one guest's
 * burst locks out the whole venue; set too high, a client can spoof
 * `X-Forwarded-For` and bypass the limit entirely. Hence `TRUST_PROXY_HOPS` is
 * explicit configuration rather than a guess.
 */

/**
 * The client's address, collapsed to a /56 for IPv6.
 *
 * A raw IPv6 address is not a usable rate-limit key: a residential allocation is
 * routinely a /64, so one client has 2^64 addresses and a per-address limit is no limit
 * at all. `ipKeyGenerator` collapses the address to its subnet, which is what makes the
 * bucket mean "this client" rather than "this address this second".
 *
 * express-rate-limit warns at startup (`ERR_ERL_KEY_GEN_IPV6`) when a custom key
 * generator uses `req.ip` without it — the warning is how this was caught.
 */
export const clientKey = (req: Request): string => ipKeyGenerator(req.ip ?? 'unknown')

/** What a stream refused for want of a slot is told to wait, 429 or 503 alike. */
export const STREAM_RETRY_AFTER_SECONDS = 30

/** The bucket for a request with no event in its path — and for one whose event is not a slug. */
const NO_EVENT = 'none'

/**
 * The event half of an upload or reaction key, **parsed** rather than interpolated.
 *
 * Both limiters are mounted before `requireGuest`, deliberately: a flood has to be
 * refused before it costs an HMAC verification and two repository reads. The price is
 * that nothing has looked at `:eventSlug` yet when the key is built, so interpolated
 * raw it is whatever the caller typed — a path segment bounded only by the server's URL
 * limit, and a different one on every request. Each distinct value mints its own entry
 * in the in-memory store, so the caller chose both how many keys existed and how large
 * each one was. The window resets every minute, which is why this was never unbounded;
 * it was still a memory amplification factor of several thousand per request.
 *
 * `Slug.create` is the same parse `requireGuest` runs a moment later, so a key can only
 * ever contain something that could name a real event — at most `Slug.maxLength`
 * characters — and everything that could not collapses into the one `'none'` bucket
 * that already covered a route with no event in its path. A client spraying invented
 * slugs now spends a single bucket and gets limited on it, instead of buying a fresh
 * one with every request.
 */
const eventKey = (req: Request): string => {
  const slug = Slug.create(req.params['eventSlug'])
  return slug.ok ? slug.value.value : NO_EVENT
}

/** The `res.locals` flag of {@link refusalIsNoGuess}. */
const NO_GUESS = 'refusalIsNoGuess'

/**
 * Tells the failures-only limiters that the refusal this request is about to get is not a wrong
 * guess, so it gives its hit back like a success. For a door whose 4xx answers are mostly something
 * else: `POST /api/auth/password` refuses a new password the policy dislikes with a 400, and that
 * person has not guessed anything. The default stays the other way round: a route that never calls
 * this counts every answer of 400 or more.
 */
export const refusalIsNoGuess = (res: Response, noGuess: boolean): void => {
  res.locals[NO_GUESS] = noGuess
}

const isNotAFailedGuess = (_req: Request, res: Response): boolean =>
  res.statusCode < 400 || res.locals[NO_GUESS] === true

interface LimiterOptions {
  readonly windowMs: number
  readonly limit: number
  /** The `error.code` of the 429. */
  readonly code: string
  /** The bucket. Absent, `express-rate-limit`'s own: the client's address, IPv6 collapsed. */
  readonly key?: (req: Request) => string
  /** Count failures only: a request that answered below 400 gives its hit back. */
  readonly skipSuccessful?: boolean
  /**
   * Count only the requests this says to: every other one gives its hit back once answered. For a door
   * where the handler knows what was worth counting (a guest created, not a guest who came back).
   */
  readonly countOnly?: (res: Response) => boolean
}

/**
 * **The one `express-rate-limit` call of this module** (HTTP-L-04), and the one place a limited request
 * is answered (HTTP-M-14): through `sendError`, so the 429 has the error shape and, because
 * `express-rate-limit` sets `Retry-After` itself before it calls the handler, the header docs/API.md
 * section 1 promises. Every other limiter below is this with its numbers.
 */
const windowLimiter = ({
  windowMs,
  limit,
  code,
  key,
  skipSuccessful = false,
  countOnly,
}: LimiterOptions): RateLimitRequestHandler =>
  rateLimit({
    windowMs,
    limit,
    ...(skipSuccessful
      ? { skipSuccessfulRequests: true, requestWasSuccessful: isNotAFailedGuess }
      : {}),
    ...(countOnly
      ? {
          skipFailedRequests: true,
          requestWasSuccessful: (_req: Request, res: Response) => countOnly(res),
        }
      : {}),
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    ...(key ? { keyGenerator: key } : {}),
    handler: (_req, res) => {
      sendError(res, DomainError.rateLimited(code))
    },
  })

/** A per-minute bucket: what every public door of this module is. */
const limiter = (perMinute: number, code: string, keyBy?: (req: Request) => string) =>
  windowLimiter({ windowMs: 60_000, limit: perMinute, code, ...(keyBy ? { key: keyBy } : {}) })

/**
 * The join endpoint is the one an attacker would enumerate, so it is limited hardest
 * relative to its legitimate use: a guest joins once.
 *
 * Per address, 200 a minute by default, and each guest costs **two** hits (the lookup and the
 * join), so a venue behind one address admits about a hundred guests a minute. What the number
 * must still bound is guessing: at the default length a code is one of 32^6 = 1,073,741,824, so
 * one address sweeping the whole space at 200 a minute needs 5.4 million minutes, about ten
 * years, and finds one particular active code after five years on average; ten characters is 32^10,
 * about 1.1e15. A botnet spreads the rate over addresses, which the code's length and its
 * rotation are for; there is deliberately no bucket per code.
 *
 * `GET /join/:code` asks the same question, so `publicRoutes` mounts **one instance** of this on
 * both: two would be two budgets for testing codes.
 */
export const joinLimiter = (perMinute: number): RateLimitRequestHandler =>
  limiter(perMinute, 'rate.limited')

/** The `res.locals` flag of a guest refused for their own places alone, the box having room. */
const OWN_SHARE_REFUSAL = 'ownShareRefusal'

/** Whether this `upload.busy` says nothing about the load of the box (read by the statistics). */
export const isOwnShareRefusal = (res: Response): boolean => res.locals[OWN_SHARE_REFUSAL] === true

/** The `res.locals` flag of {@link joinCreationLimiter}. */
const GUEST_CREATED = 'guestCreated'

/** Called by `POST /join` when the use case created a guest row, so the creation limiter counts it. */
export const markGuestCreated = (res: Response): void => {
  res.locals[GUEST_CREATED] = true
}

/** New guest identities one address may mint per event and hour. See {@link joinCreationLimiter}. */
export const JOIN_CREATIONS_PER_HOUR = 500

/**
 * New guest identities per client address and event, an hour at a time (L2 of the 05/12 review).
 *
 * `MAX_GUESTS_PER_EVENT` bounds the rows of an event; this keeps **one address** from filling it. It
 * counts **creations only**: a request the handler did not flag with {@link markGuestCreated} (a
 * re-join, a rename, a refusal) gives its hit back, so a guest reloading the join page spends nothing.
 *
 * 500 an hour is deliberately far above what a room needs: a venue shares one NAT address, and even
 * a three hundred guest wedding arrives at a few new phones a minute, so no real party gets near it,
 * while a script minting identities from one address is stopped after the first few minutes.
 * Spread over many addresses it is the ceiling that stops it.
 *
 * The event is named by its **join code**, folded as `joinEvent` folds it: a join carries a code and
 * not a slug, and the limiter runs before anything has resolved it. An unreadable code collapses
 * into one bucket, like `eventKey`, so a caller cannot mint keys by inventing codes. Mounted on
 * `POST /join` only: the lookup creates nothing.
 */
export const joinCreationLimiter = (
  perHour: number = JOIN_CREATIONS_PER_HOUR,
): RateLimitRequestHandler =>
  windowLimiter({
    windowMs: 60 * 60_000,
    limit: perHour,
    code: 'rate.limited',
    key: (req) => {
      const body: unknown = req.body
      const raw =
        typeof body === 'object' && body !== null
          ? (body as { joinCode?: unknown }).joinCode
          : undefined
      const code = JoinCode.create(raw)
      return `${clientKey(req)}:${code.ok ? code.value.value : NO_EVENT}`
    },
    countOnly: (res) => res.locals[GUEST_CREATED] === true,
  })

/** Login. Combined with bcrypt's cost, this puts online guessing out of reach. */
export const loginLimiter = (perMinute: number): RateLimitRequestHandler =>
  limiter(perMinute, 'rate.limited')

/**
 * The two unauthenticated endpoints of a password reset: asking for a link and spending one.
 *
 * The sign-in budget (`LOGIN_RATE_LIMIT_PER_MINUTE`) on purpose and not a number of its own:
 * all three are doors an anonymous stranger can knock on, they are guarded by the same
 * client address, and an operator who tuned one for their venue meant them all. **One
 * limiter per route**, each built by its own call — `express-rate-limit` gives every call
 * its own store, so asking for a link cannot spend the allowance for using one.
 *
 * What this does not bound is *whom* a stranger asks about: a hundred addresses a minute from
 * a hundred networks. That is the per-address cap inside `requestPasswordReset`, which counts
 * what was actually issued rather than what was attempted.
 */
export const passwordResetLimiter = (perMinute: number): RateLimitRequestHandler =>
  limiter(perMinute, 'rate.limited')

/**
 * The two public doors of an invitation link: looking at what it offers, and accepting it
 * (G2-09 / P3-10).
 *
 * The sign-in budget again, for the reason {@link passwordResetLimiter} gives, and **one
 * limiter per route**: each is built by its own call, so a stranger who tries links on the
 * preview does not spend the allowance of the person accepting one. The link is 256 random
 * bits, so this is about cost — a hash and a lookup per attempt, and a bcrypt hash per
 * acceptance with a password — and not about guessing.
 */
export const invitationLimiter = (perMinute: number): RateLimitRequestHandler =>
  limiter(perMinute, 'rate.limited')

/**
 * The public signup form (spec 31): `SIGNUP_RATE_LIMIT_PER_HOUR` requests per client address and
 * hour, **hourly and not per minute** because the abuse it bounds is mail sent to strangers, and an
 * hour is the unit of that. Every request counts, whatever the answer (a honeypot hit, a request
 * for an address already waiting), so the limit cannot be used to tell addresses apart.
 *
 * It bounds one source and says nothing of many: five addresses at ten an hour reach the day's
 * ceiling of fifty, which is why `SIGNUP_MAX_PER_DAY` and its audit line exist
 * (docs/SECURITY.md, "Signup").
 */
export const signupLimiter = (perHour: number): RateLimitRequestHandler =>
  windowLimiter({ windowMs: 60 * 60_000, limit: perHour, code: 'rate.limited' })

/**
 * The **first stage** of the upload limit: a flood ceiling per IP **and** event, mounted ahead
 * of `requireGuest` so that a flood is refused before it costs an HMAC verification and two
 * repository reads.
 *
 * A whole table of guests at a wedding shares one access point and therefore one public IP, so
 * this number must sit far above what a room sends (`UPLOAD_RATE_LIMIT_PER_IP_PER_MINUTE`,
 * 300): it stops a script, not a venue. What one guest may send is the second stage,
 * {@link uploadGuestLimiter}. Including the event keeps a burst on one event from affecting
 * another on the same box, and the byte quota is what actually bounds a determined guest.
 */
export const uploadLimiter = (perMinute: number): RateLimitRequestHandler =>
  limiter(perMinute, 'rate.limited', (req) => `${clientKey(req)}:${eventKey(req)}`)

/**
 * The **first stage** of the reaction limit: a flood ceiling per IP **and** event, ahead of
 * `requireGuest`, for the reason {@link uploadLimiter} gives
 * (`REACTION_RATE_LIMIT_PER_IP_PER_MINUTE`). Reactions are cheap but tappable at speed; what one
 * guest may tap is {@link reactionGuestLimiter} and then the domain budget.
 */
export const reactionLimiter = (perMinute: number): RateLimitRequestHandler =>
  limiter(perMinute, 'reaction.rateLimited', (req) => `${clientKey(req)}:${eventKey(req)}`)

/**
 * The guest of this request, as a key: the event and the guest **`requireGuest` verified**, read
 * from `req.context.guest` and never from the cookie, which where the first stage sits has not
 * been checked and which a caller could change on every request to mint a fresh bucket.
 *
 * The fallback to the address and event is defensive only, reached if a limiter built on this
 * were mounted ahead of `requireGuest` by mistake, and keeps it a limiter rather than a crash,
 * as {@link accountKey} does.
 */
const guestKey = (req: Request): string => {
  const principal = req.context.guest
  return principal === undefined
    ? `${clientKey(req)}:${eventKey(req)}`
    : `guest:${principal.eventId}:${principal.guest.id}`
}

/**
 * The **second stage** of the upload limit: photos and clips per **guest** and event
 * (`UPLOAD_RATE_LIMIT_PER_MINUTE`, 12), mounted **right after `requireGuest`** and so ahead of
 * the multipart parser: a refused request never has its body read. Keyed by the verified guest,
 * so two guests behind one access point have a budget each, which the address-keyed first stage
 * could never give them. Same code and `Retry-After` as that stage.
 */
export const uploadGuestLimiter = (perMinute: number): RateLimitRequestHandler =>
  limiter(perMinute, 'rate.limited', guestKey)

/** The second stage of the reaction limit, per **guest** and event, after `requireGuest`. */
export const reactionGuestLimiter = (perMinute: number): RateLimitRequestHandler =>
  limiter(perMinute, 'reaction.rateLimited', guestKey)

/**
 * Every write a guest's device token can make that is not an upload or a reaction: a caption,
 * taking a photo back, withdrawing a reaction, acknowledging the privacy notice, renaming
 * oneself (HTTP-H-01).
 *
 * The token is free - `POST /api/join` is public - so holding one proves nothing about the
 * caller's intent, and a caption edit is announced to every screen holding the wall or a
 * moderation console open (`photo.captionChanged`), so a loop on one pending photo was a
 * stream of refetches for every watcher. Keyed by IP **and** event for the reason
 * {@link uploadLimiter} gives, and **left per address on purpose**: these writes are rare and
 * cheap, 300 a minute is five a second for a whole room, which a wedding does not approach, and
 * a per-guest stage would add a variable with nothing to protect. Mounted ahead of `requireGuest` so a flood is dropped
 * before it costs an HMAC verification and two repository reads.
 *
 * **One bucket for all five routes, built once by the caller**: `express-rate-limit` mints a
 * fresh `MemoryStore` per call, so a call inside each router would be two allowances under one
 * configuration key (see `uploadRateLimiter` in `server.ts`). A guest captioning and
 * acknowledging at once is one guest.
 */
export const guestWriteLimiter = (perMinute: number): RateLimitRequestHandler =>
  limiter(perMinute, 'rate.limited', (req) => `${clientKey(req)}:${eventKey(req)}`)

/**
 * What one guest may write in the guestbook per minute, writing and taking back together.
 *
 * A constant and not a setting, on purpose (spec 01): there is no variable to document, and the
 * number is sized by what a person does (a message, a correction, a second thought) with room for
 * a double tap, while the loop it exists to stop is hundreds a minute.
 */
export const GUESTBOOK_WRITES_PER_GUEST_PER_MINUTE = 6

/**
 * The **second stage** of the guestbook limit, per **guest** and event, after `requireGuest`.
 * Keyed by the verified guest, like {@link uploadGuestLimiter}; see `guestbookRoutes.ts` for why
 * the ceiling of three messages does not make it redundant.
 */
export const guestbookGuestLimiter = (perMinute: number): RateLimitRequestHandler =>
  limiter(perMinute, 'rate.limited', guestKey)

// ------------------------------------------------------------ saving from the feed --

/**
 * How many photographs one **guest** may save per minute (spec 24, section 5.4).
 *
 * A constant and not a setting, like {@link GUESTBOOK_WRITES_PER_GUEST_PER_MINUTE}: no variable to
 * document, and sized by what a person does (one share sheet per photograph, a batch of ten
 * and retries after a bad connection) with room to spare, against a loop that wants hundreds.
 * **Not measured**: the figure is a starting value and `docs/OPERATING.md` says so.
 */
export const SAVES_PER_GUEST_PER_MINUTE = 40

/**
 * How many saves one address **and** event may make per minute, whoever the guests behind it are.
 *
 * A venue shares one address, so this sits far above what a room does (a hundred guests at ten
 * photographs each in a minute is the pessimistic evening) and below what a script does; at about
 * 1 MB a photograph it caps the worst minute of a box at roughly 600 MB. The first stage, ahead of
 * `requireGuest`, for the reason {@link uploadLimiter} gives.
 */
export const SAVES_PER_ADDRESS_PER_MINUTE = 600

/**
 * How many saves one guest may have **open** at the same time.
 *
 * Counted per guest and **never per address**: a whole room shares the venue's address
 * (`clientKey`), and a ceiling of a few per address would refuse most of two hundred guests at the
 * end of the evening. The guest is the key the cookie proves, and two is a phone finishing one
 * photograph while it asks for the next.
 */
export const SAVES_OPEN_PER_GUEST = 2

/**
 * How many saves the box serves at once, across every guest and event: the backstop that protects
 * the machine, as {@link SAVES_PER_GUEST_PER_MINUTE} protects against one phone. A starting value,
 * **to be measured** against the offer's real bandwidth (spec 24, section 5.4).
 */
export const SAVES_OPEN_TOTAL = 64

/** The first stage of the save limit, per address and event, **ahead of `requireGuest`**. */
export const saveAddressLimiter = (perMinute: number): RateLimitRequestHandler =>
  limiter(perMinute, 'rate.limited', (req) => `${clientKey(req)}:${eventKey(req)}`)

/** The second stage, per **guest** and event, mounted right after `requireGuest`. */
export const saveGuestLimiter = (perMinute: number): RateLimitRequestHandler =>
  limiter(perMinute, 'rate.limited', guestKey)

/**
 * The concurrency bound of the save route: {@link SAVES_OPEN_PER_GUEST} per guest, {@link SAVES_OPEN_TOTAL}
 * on the box, with **counters of its own** so that guests cannot fill the places of the shared
 * gallery's ZIP or of the host's exports, nor the reverse. Mount it **after `requireGuest`**, which
 * is what puts the guest on the request; a slot goes back when the response closes, a refusal by
 * the use case included. A phone that takes nothing for {@link DOWNLOAD_STALL_MS} has its connection
 * closed and its place given back.
 */
export const saveConcurrencyLimiter = ({
  perGuest = SAVES_OPEN_PER_GUEST,
  total = SAVES_OPEN_TOTAL,
}: { readonly perGuest?: number; readonly total?: number } = {}): StreamLimiter =>
  streamConnectionLimiter({
    perClient: perGuest,
    total,
    key: guestKey,
    stallMs: DOWNLOAD_STALL_MS,
  })

/**
 * How many guest feed streams (`GET /events/:slug/feed/stream`) one guest holds open. Two covers a
 * reload whose old socket is still closing; a third is a phone that forgot to close one.
 */
export const GUEST_STREAMS_PER_GUEST = 2

/**
 * How many guest feed streams the box holds open, all events together. A constant and not an
 * environment variable (ADR 0026): it must be checked against the box's file-descriptor limit and the
 * reverse proxy's before it moves, and a knob nobody sets would only be a second place to forget.
 */
export const GUEST_STREAMS_TOTAL = 1000

/**
 * The concurrency bound of the guest feed's stream: {@link GUEST_STREAMS_PER_GUEST} per **guest**, not
 * per address (a room behind one venue Wi-Fi shares one), {@link GUEST_STREAMS_TOTAL} on the box, with
 * **counters of its own** so that guests cannot fill the places of the wall's stream or of the
 * moderation console's (`MAX_STREAMS_PER_CLIENT`, `MAX_STREAMS_TOTAL`), nor the reverse. Mount it
 * **after `requireGuest`**, which is what puts the guest on the request. The refusals are the stream
 * limiter's own: `429` for the guest, `503` for the box, both with a `Retry-After`.
 */
export const guestFeedStreamLimiter = ({
  perGuest = GUEST_STREAMS_PER_GUEST,
  total = GUEST_STREAMS_TOTAL,
}: { readonly perGuest?: number; readonly total?: number } = {}): StreamLimiter =>
  streamConnectionLimiter({ perClient: perGuest, total, key: guestKey })

// -------------------------------------------------------------- event creation --

/**
 * The account that created the request, as a rate-limit key.
 *
 * `requireUser` runs ahead of this limiter on `POST /events` and leaves
 * `req.context.user` set, so the account is on the request by the time this reads it.
 * The fallback to {@link clientKey} is defensive only — reached if this were ever
 * mounted ahead of `requireUser` by mistake — and keeps the limiter a limiter rather
 * than a crash, the same way `eventKey` collapses an unparseable slug into one bucket
 * instead of refusing to key the request at all.
 */
const accountKey = (req: Request): string => req.context.user?.userId ?? clientKey(req)

/**
 * How many events one **account** may create per hour (P4-09 / D-14).
 *
 * Keyed by account rather than address, unlike every other limiter in this file: an
 * office, a venue's guest Wi-Fi, or a shared office address is one IP behind which many
 * hosts work, and a host who already created six events today must not spend an
 * allowance a colleague on the same router never touched — nor must one host's burst
 * leave a colleague locked out. The flip side of `uploadLimiter`'s reasoning for keying
 * on **event**: there the shared address is the attack surface to protect against, here
 * it is the legitimate case the key must not punish.
 *
 * An hour, not a minute: event creation is the one write here that is rare by nature —
 * a host opens one event per occasion — so the window this limiter resets on is sized
 * to the behaviour it is bounding, same as the gallery unlock's fifteen minutes is.
 */
export const eventCreationLimiter = (perHour: number): RateLimitRequestHandler =>
  windowLimiter({
    windowMs: 60 * 60_000,
    limit: perHour,
    code: 'event.creationRateLimited',
    key: accountKey,
  })

// ------------------------------------------------------------- invitations --

/**
 * How many invitations one **account** may write per hour, to any address (G2-09 / P3-10).
 *
 * The per-address cap inside `issueInvitation` bounds what any one inbox is sent; it says
 * nothing about **how many inboxes** a host can reach, and every invitation is a mail from the
 * box's own sender address that names the host's event. This bounds that: thirty an hour is
 * three events' worth of helpers, and a host does not write thirty a minute.
 *
 * Keyed by account, for the reason {@link eventCreationLimiter} gives: an office behind one
 * address is the legitimate case, and a colleague's burst must not lock a host out. After
 * `requireCapability`, which is what puts the account on the request.
 *
 * Thirty an hour by default, `INVITATION_RATE_LIMIT_PER_HOUR`.
 */
export const invitationIssueLimiter = (perHour: number): RateLimitRequestHandler =>
  windowLimiter({ windowMs: 60 * 60_000, limit: perHour, code: 'rate.limited', key: accountKey })

// ------------------------------------------------------- operator's lookup --

/**
 * The operator's lookup of an event (`GET /api/site/events/lookup`, launch review S5) answers
 * "which event does this slug, join code or name name?", and **a join code is a bearer
 * credential**: an unlimited lookup from a hijacked operator session would be an oracle for
 * guessing them, and for confirming which names are events. So it is limited twice, **per
 * account and per address**, each a few a minute, and neither is configurable (a console that
 * needs more than ten lookups a minute is a script). Two limiters, built by two calls, because
 * `express-rate-limit` gives each its own store.
 */
export const SITE_LOOKUPS_PER_ACCOUNT_PER_MINUTE = 10
export const SITE_LOOKUPS_PER_ADDRESS_PER_MINUTE = 30

export const siteLookupAccountLimiter = (perMinute: number): RateLimitRequestHandler =>
  windowLimiter({ windowMs: 60_000, limit: perMinute, code: 'rate.limited', key: accountKey })

export const siteLookupAddressLimiter = (perMinute: number): RateLimitRequestHandler =>
  limiter(perMinute, 'rate.limited')

// ------------------------------------------------------------ venue photo --

/**
 * How many venue photographs one **account** may upload per hour.
 *
 * Each one is a decode and a re-encode on the box that may be projecting a live event, and
 * a host choosing their ground tries a few and settles: ten an hour is generous for that and
 * nothing for a script. Keyed by account for `eventCreationLimiter`'s reason, and placed after
 * `requireCapability`, which is what puts the account on the request. Ten an hour by default,
 * `VENUE_PHOTO_RATE_LIMIT_PER_HOUR`.
 */
export const venuePhotoLimiter = (perHour: number): RateLimitRequestHandler =>
  windowLimiter({ windowMs: 60 * 60_000, limit: perHour, code: 'rate.limited', key: accountKey })

// -------------------------------------------------------------- photo book --

/**
 * How many book requests one **account** may send per hour, whatever the answer. The real ceiling
 * is the event's three a day, counted in the database; this one only stops a script from
 * hammering a route that reads and writes rows. Keyed by account for `eventCreationLimiter`'s
 * reason, and placed after `requireCapability`. Twenty an hour by default, `BOOK_REQUEST_RATE_LIMIT_PER_HOUR`.
 */
export const bookRequestLimiter = (perHour: number): RateLimitRequestHandler =>
  windowLimiter({ windowMs: 60 * 60_000, limit: perHour, code: 'rate.limited', key: accountKey })

/**
 * The host's draft of the photo book (spec 47): a window of one minute, **per account**, with a counter of its own that shares
 * nothing with `bookRequestLimiter` (twenty an hour, for `POST /book`). A text typed in the editor leaves as
 * `setText` every 350 ms, so the writes (`edits`, `options`) get 120 a minute, and the reads (`GET /book/draft`, and the
 * preview, which had no limiter) 60. Each is built once and shared by the routes it covers, so they count together.
 */
export const BOOK_DRAFT_WRITES_PER_ACCOUNT_PER_MINUTE = 120
export const BOOK_DRAFT_READS_PER_ACCOUNT_PER_MINUTE = 60

export const bookDraftLimiter = (perMinute: number): RateLimitRequestHandler =>
  windowLimiter({ windowMs: 60_000, limit: perMinute, code: 'rate.limited', key: accountKey })

// ------------------------------------------------------ verified archive --

/**
 * How many archive requests (`POST /export`) one **account** may send per hour, whatever the
 * answer (spec 22). The real ceilings are the event's three a day, counted in the database, and
 * one preparation at a time on the box; this one only stops a script from hammering a route that
 * reads and writes rows. A constant and not a variable: the feature adds none for it. Keyed by
 * account for `eventCreationLimiter`'s reason, placed after `requireCapability`, and **its own
 * counter**, so a host's archive requests never spend their photo-book allowance.
 */
export const EXPORT_REQUESTS_PER_ACCOUNT_PER_HOUR = 20

export const exportRequestLimiter = (perHour: number): RateLimitRequestHandler =>
  windowLimiter({ windowMs: 60 * 60_000, limit: perHour, code: 'rate.limited', key: accountKey })

/**
 * Downloads of the finished PDF per account per minute. A phone on a bad network resumes with
 * `Range` requests, so the budget is generous; a PDF is up to 300 MB, so it is not unlimited.
 */
export const BOOK_DOWNLOADS_PER_ACCOUNT_PER_MINUTE = 30

export const bookDownloadLimiter = (perMinute: number): RateLimitRequestHandler =>
  windowLimiter({ windowMs: 60_000, limit: perMinute, code: 'rate.limited', key: accountKey })

/**
 * How many logos one **account** may send per hour: the venue photograph's reasoning, with a
 * counter of its own so a host who is choosing their photograph cannot lock themselves out of
 * their logo (each call builds its own store). Ten an hour by default, `LOGO_RATE_LIMIT_PER_HOUR`.
 */
export const logoLimiter = (perHour: number): RateLimitRequestHandler =>
  windowLimiter({ windowMs: 60 * 60_000, limit: perHour, code: 'rate.limited', key: accountKey })

// ------------------------------------------------------ announcements --

/**
 * How many announcement writes (schedule, edit, launch, delete) one **account** may send per
 * minute (spec 21). A host at an evening taps a handful of these; a script does not need a
 * hundred. The real ceiling is the event's fifty rows, counted in the database: this one only
 * stops a loop from hammering a route that reads and writes rows in a transaction, and every one
 * of those writes publishes a signal that makes every projector read again.
 *
 * A constant and not an environment variable (the feature adds none), keyed by account for
 * `eventCreationLimiter`'s reason, and placed after `requireCapability`, which puts the account on the
 * request.
 */
export const ANNOUNCEMENT_WRITES_PER_ACCOUNT_PER_MINUTE = 60

export const announcementWriteLimiter = (perMinute: number): RateLimitRequestHandler =>
  windowLimiter({ windowMs: 60_000, limit: perMinute, code: 'rate.limited', key: accountKey })

/**
 * How many wall remote commands (pause, resume, feature, QR) one **account** may send per minute (spec 40).
 * A host at an evening taps a handful; a script does not need sixty. Every command that changes the state
 * publishes a signal that makes every projector read again, which is what this bounds. No existing limiter
 * covers these routes (the announcements' one counts announcements); a counter of its own, so a host who
 * pauses the wall cannot lock themselves out of their announcements. A constant, keyed by account, placed after
 * `requireCapability`.
 */
export const WALL_REMOTE_WRITES_PER_ACCOUNT_PER_MINUTE = 60

export const wallRemoteWriteLimiter = (perMinute: number): RateLimitRequestHandler =>
  windowLimiter({ windowMs: 60_000, limit: perMinute, code: 'rate.limited', key: accountKey })

/**
 * The writes of the preparation checklist (spec 38): an agreement, the hiding of the list. A host
 * taps them a few times in an evening, so the ceiling is a runaway client's and nothing else.
 */
export const PREPARATION_WRITES_PER_ACCOUNT_PER_MINUTE = 60

/**
 * Starting a rehearsal (spec 38): five an hour **per event**, so a host who keeps pressing "Recommencer"
 * cannot make the box mint and erase photographs without end. Keyed by the event in the path, after
 * `requireCapability` has resolved it, and counted even when refused: a start is the costly act.
 */
export const testSessionLimiter = (perHour: number): RateLimitRequestHandler =>
  windowLimiter({ windowMs: 60 * 60_000, limit: perHour, code: 'rate.limited', key: eventKey })

export const preparationWriteLimiter = (perMinute: number): RateLimitRequestHandler =>
  windowLimiter({ windowMs: 60_000, limit: perMinute, code: 'rate.limited', key: accountKey })

// ------------------------------------------------------------ second factor --

/**
 * The second step of a sign-in, a step-up and the start of an enrolment, per client address.
 *
 * The sign-in budget (`LOGIN_RATE_LIMIT_PER_MINUTE`) on purpose, for the reason
 * {@link passwordResetLimiter} gives, and **one limiter per route** — each built by its own
 * call, because `express-rate-limit` gives every call its own store and a code guessed at one
 * door must not spend the allowance of another.
 */
export const secondFactorLimiter = (perMinute: number): RateLimitRequestHandler =>
  limiter(perMinute, 'rate.limited')

/**
 * The account a second-factor request is about, as a key: the signed-in account, or the one a
 * half-finished sign-in is for. Both come from the server-side session, never from the body —
 * a caller cannot choose a key, and cannot point the budget of another account at themselves.
 * Falls back to the address for a request with neither, which the handler refuses anyway.
 */
const secondFactorAccountKey = (req: Request): string => {
  const session = req.session as unknown as SessionPayload | undefined
  const who = req.context.user?.userId ?? session?.pendingSecondFactor?.userId
  return who === undefined ? clientKey(req) : `account:${who}`
}

/**
 * Wrong attempts per **account**, from every address together
 * ({@link SECOND_FACTOR_FAILURES_PER_ACCOUNT} per quarter of an hour), counting failures only.
 *
 * The control that makes six digits a defensible secret against a distributed guesser: the
 * per-address limiter and the five-try cap of one half-finished sign-in each stop one source,
 * and each member of a botnet stays under both. Keyed by account, they all spend one budget.
 * Failures only (`skipSuccessfulRequests`), so the owner who types their code correctly spends
 * nothing and cannot be locked out by an attacker's volume of *successes* — there are none —
 * only by their failures, which then cost the attacker the same quarter of an hour.
 */
export const secondFactorAccountLimiter = (): RateLimitRequestHandler =>
  windowLimiter({
    windowMs: SECOND_FACTOR_FAILURE_WINDOW_MS,
    limit: SECOND_FACTOR_FAILURES_PER_ACCOUNT,
    code: 'auth.tooManySecondFactorAttempts',
    key: secondFactorAccountKey,
    skipSuccessful: true,
  })

// ----------------------------------------------------------- shared gallery --

/**
 * The gallery's pages, per client (roadmap §4.1).
 *
 * Its own bucket rather than a share of another, because it is the one surface a stranger
 * reaches with nothing but a URL: a link forwarded to a group chat is opened by people
 * this box has never seen, and none of them should spend a wedding guest's upload
 * allowance or be spent by it. Per client and not per link, so a crawler walking a leaked
 * link cannot also walk every other link from the same address on a fresh budget.
 */
export const galleryLimiter = (perMinute: number): RateLimitRequestHandler =>
  limiter(perMinute, 'rate.limited', clientKey)

/**
 * The gallery's bytes, per client, on a separate and larger budget.
 *
 * A grid of sixty thumbnails is sixty requests the moment it renders, so a limit sized for
 * pages would starve the grid, and one sized for the grid would let the pages be walked at
 * sixty times the speed they need to be.
 */
export const galleryMediaLimiter = (perMinute: number): RateLimitRequestHandler =>
  limiter(perMinute, 'rate.limited', clientKey)

/**
 * The public page of a guest invitation and its logo, per client address (spec 29).
 *
 * Its own bucket, sized like the join endpoint (`GUEST_INVITE_RATE_LIMIT_PER_MINUTE`, 200): three
 * hundred guests behind the venue's Wi-Fi open the invitation within minutes of the party starting,
 * and none of them should spend a wedding guest's upload allowance. What it must still bound is
 * guessing, and a token is 80 random bits. The page and its logo **share one instance**, so a
 * guesser has one budget, not two.
 */
export const guestInviteLimiter = (perMinute: number): RateLimitRequestHandler =>
  limiter(perMinute, 'rate.limited', clientKey)

/**
 * `POST /api/i/mail-stop/:stopToken` (spec 45): per address only. The token is the credential and it carries no
 * event, so nothing else keys it, and the limiter's memory never holds one. Built once by `server.ts`.
 */
/**
 * The stop route's own budget per address per minute (spec 45). A constant, apart from the replies' write budget: a
 * mail client or a scanner posting a handful of links must not be refused because a household is busy answering, and
 * the route writes at most one erasure per call.
 */
export const GUEST_MAIL_STOP_PER_IP_PER_MINUTE = 120

export const guestMailStopLimiter = (perMinute: number): RateLimitRequestHandler =>
  limiter(perMinute, 'rate.limited', clientKey)

/**
 * `POST /api/i/:token/rsvp/recover` (spec 45, G2): ten a minute per address, **apart from** the replies' write budget
 * (which a household busy answering can use up, and which is sized for answers, not for mails). The request always
 * says "on its way", so a script can ask for nothing more than the address's three mails a day; this bounds how fast
 * one client can try addresses. A constant, like the stop route's.
 */
export const GUEST_RECOVER_PER_IP_PER_MINUTE = 10

export const guestRecoverLimiter = (perMinute: number): RateLimitRequestHandler =>
  limiter(perMinute, 'rate.limited', clientKey)

/**
 * What one invitation may take in writes to its replies per minute, **from every address together**.
 * A constant, like the guestbook's per-guest figure: the per-address budget is the setting
 * (`GUEST_RSVP_RATE_LIMIT_PER_MINUTE`), and this one only bounds a flood spread over many
 * addresses against one party: three hundred guests answering within the minute the message goes
 * out is the legitimate peak, one reply each.
 */
export const GUEST_RSVP_WRITES_PER_INVITE_PER_MINUTE = 300

/**
 * The invitation a request is for, as a key: its token **digested** (the limiter's own memory must
 * never hold a link), and one shared bucket for anything that is not token-shaped, so a sprayer of
 * invented links spends one allowance, not one each.
 */
const inviteKey = (req: Request): string => {
  const token = req.params['token']
  if (typeof token !== 'string' || !/^[A-Za-z0-9]{8,64}$/.test(token)) return `invite:${NO_EVENT}`
  return `invite:${createHash('sha256').update(token).digest('hex')}`
}

/**
 * The write limit of the guests' replies (spec 30, CLAUDE.md section 8): **per address and per
 * invitation**, two buckets that both have to have room. Build it **once** (`server.ts`): the POST,
 * PUT and DELETE of a guest are one guest and one allowance, and `express-rate-limit` mints a store
 * per call. Reads stay under {@link guestInviteLimiter}.
 */
export const guestRsvpWriteLimiters = (perAddressPerMinute: number): readonly RequestHandler[] => [
  limiter(perAddressPerMinute, 'rate.limited', clientKey),
  limiter(GUEST_RSVP_WRITES_PER_INVITE_PER_MINUTE, 'rate.limited', inviteKey),
]

/** A quarter of an hour: long enough to stop a guesser, short enough to forgive a typo. */
const UNLOCK_WINDOW_MS = 15 * 60_000

/**
 * The link a password attempt is for, as a key — digested, so the limiter's own memory
 * never holds a gallery's token, and collapsed to one bucket for anything that is not
 * token-shaped so a sprayer of invented links spends one allowance, not one each.
 */
const galleryLinkKey = (req: Request): string => {
  const token = req.params['token']
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return `link:${NO_EVENT}`
  return `link:${createHash('sha256').update(token).digest('hex')}`
}

export interface GalleryUnlockLimits {
  /** Failed attempts one client may make, across every link, per window. */
  readonly perClient: number
  /** Failed attempts one link may take, from every client together, per window. */
  readonly perLink: number
}

/**
 * Password attempts, limited **per client and per link**, and counting failures only.
 *
 * Two limits because each closes what the other leaves open. Per client alone, a botnet
 * gets a fresh allowance per address against one link; per link alone, one address can
 * spend a link's whole allowance and lock its family out. Together, a guesser gets a few
 * tries from anywhere and a few dozen in total, per quarter hour, against a password the
 * account policy already made twelve characters long.
 *
 * **Failures only** (`skipSuccessfulRequests`): thirty relatives unlocking the same album
 * on the morning after spend nothing, so the per-link limit is a ceiling on guessing
 * rather than on the family. A dead link's answer is a failure too, so this is also the
 * limit on probing for tokens through the unlock route.
 */
export const galleryUnlockLimiters = ({
  perClient,
  perLink,
}: GalleryUnlockLimits): readonly RequestHandler[] =>
  [
    { limit: perClient, keyGenerator: clientKey },
    { limit: perLink, keyGenerator: galleryLinkKey },
  ].map(({ limit, keyGenerator }) =>
    windowLimiter({
      windowMs: UNLOCK_WINDOW_MS,
      limit,
      code: 'gallery.tooManyAttempts',
      key: keyGenerator,
      skipSuccessful: true,
    }),
  )

/**
 * How many event streams one client key may hold **open at the same time**.
 *
 * Twelve is several times the legitimate load and still nowhere near a denial of
 * service. Only two screens in the product open a stream — the projected wall and the
 * moderation console — and guests hold none, so one venue behind one public address is
 * a projector, a host's laptop and a moderator or two. The headroom is for a reload,
 * where the replacement connection can briefly overlap the one it replaces.
 */
const MAX_STREAMS_PER_CLIENT = 12

/**
 * How many event streams the process serves at once, across every client and event.
 *
 * The backstop for the case the per-client limit cannot see: a botnet, or simply a
 * conference with more screens than anyone planned for. Five hundred idle sockets is
 * far inside a default file-descriptor budget and far above any single venue, so this
 * bounds the failure without being reachable by honest use.
 */
const MAX_STREAMS_TOTAL = 500

/** A concurrency limiter, plus the question "would a request be admitted?" that takes no slot. */
export type StreamLimiter = RequestHandler & {
  readonly preflight: RequestHandler
  readonly answerHead: RequestHandler
}

export interface StreamConnectionLimits {
  readonly perClient?: number
  readonly total?: number
  /**
   * Who a slot is counted against. The client address when omitted. A route behind a session passes
   * the account (see {@link hostExportLimiter}): an address is the wrong notion of "who" for a
   * moderator on a venue's shared wifi, and the right one for a stranger with a link.
   */
  readonly key?: (req: Request) => string
  /**
   * For a slot held by a download: how long its reader may take nothing before the connection is
   * closed and the slot given back ({@link DOWNLOAD_STALL_MS}). Omitted for a stream that is
   * meant to sit quiet.
   */
  readonly stallMs?: number
}

/**
 * Concurrency, not rate — the only limiter here that counts what is held rather than
 * what is spent.
 *
 * Every other public endpoint answers in milliseconds, so requests per minute bounds
 * what it costs. A stream is the opposite: no server timeout ends a response (Node's
 * `requestTimeout` only bounds how long a request takes to arrive), and one connection holds a socket, a `setInterval` and a subscription for the whole
 * evening. Two hundred of them is an afternoon's work for one laptop, needs no
 * authentication, and used to be enough to silence an event's wall — so the quantity to
 * bound is how many are open, and a client that closes one immediately gets it back.
 *
 * The key is the one every other limiter uses, IPv6 collapsed to its subnet by
 * `ipKeyGenerator`: a per-address budget would be no budget at all against a residential
 * /64, and inventing a second notion of "client" for this one route is how two limits
 * end up disagreeing about who is being limited.
 *
 * Both bounds are configurable (`MAX_STREAMS_PER_CLIENT`, `MAX_STREAMS_TOTAL`, wired
 * through `HttpConfig.realtime` — deriving a concurrency ceiling from a
 * requests-per-minute figure would still be numerology wearing a config key's clothes,
 * which is why they are their own variables rather than a share of `rateLimits`. The
 * values here remain the defaults, and are also what lets a test reach the limit in two
 * connections instead of five hundred by passing its own.
 */
export const streamConnectionLimiter = ({
  perClient = MAX_STREAMS_PER_CLIENT,
  total = MAX_STREAMS_TOTAL,
  key: keyOf = clientKey,
  stallMs,
}: StreamConnectionLimits = {}): StreamLimiter => {
  const openPerClient = new Map<string, number>()
  let openTotal = 0

  /**
   * Answers the refusal a request would get right now, and says whether it did. The one place the
   * two refusals are decided and worded, so {@link StreamLimiter.preflight} cannot answer
   * differently from the handler that acquires.
   */
  const refused = (req: Request, res: Response): boolean => {
    if (openTotal >= total) {
      // **A documented exception to `sendError`'s status table** (HTTP-M-14, listed in `send.ts`):
      // the server is full, not this client, so `503`, the same answer `/api/ready` gives about a
      // state that is temporary and nobody's fault. The kind that carries the code maps to 500.
      res.setHeader('Retry-After', String(STREAM_RETRY_AFTER_SECONDS))
      sendErrorAt(res, 503, DomainError.unexpected('service.notReady'))
      return true
    }

    if ((openPerClient.get(keyOf(req)) ?? 0) >= perClient) {
      // With the `Retry-After` section 1 promises every 429 (HTTP-M-04): it bypassed `sendError`
      // and carried none. Thirty seconds, like its 503: a slot frees the moment one of this client's
      // streams closes, and a reloading projector asks again at once.
      sendError(
        res,
        DomainError.rateLimited('rate.limited', { retryAfterSeconds: STREAM_RETRY_AFTER_SECONDS }),
      )
      return true
    }
    return false
  }

  const acquire: RequestHandler = (req, res, next) => {
    // A phone that hung up during the middlewares in front (an `await` each) has already emitted
    // its `close`: a slot taken now would never be given back, and two such aborts would lock a
    // guest out until the process restarts. There is nobody to answer.
    if (res.destroyed) return
    if (refused(req, res)) return

    const key = keyOf(req)
    const held = openPerClient.get(key) ?? 0
    openPerClient.set(key, held + 1)
    openTotal += 1
    const unwatch = stallMs === undefined ? undefined : watchDownload(req, stallMs)

    let released = false
    const release = (): void => {
      // `close` can be followed by `finish` on a short response, and a double release
      // would hand out a slot that was never taken — the shape of leak that lets the
      // ceiling drift upwards over an eight-hour run.
      if (released) return
      released = true
      unwatch?.()

      openTotal -= 1
      const current = openPerClient.get(key) ?? 0
      // The entry is dropped rather than left at zero, so the map holds one key per
      // client currently connected and not one per client ever seen.
      if (current <= 1) openPerClient.delete(key)
      else openPerClient.set(key, current - 1)
    }

    res.on('close', release)
    next()
  }

  /**
   * Passes when `acquire` would, **without taking a slot**; refuses with the very same answer
   * when it would not. For a `HEAD` that asks, before a download starts, whether it may. Still
   * check-then-act: a slot can be taken between this answer and the `GET`, and that `GET` is then
   * refused as it always was.
   */
  const preflight: RequestHandler = (req, res, next) => {
    if (refused(req, res)) return
    next()
  }

  /**
   * Mounted ahead of `acquire` on a `GET` route: a `HEAD` (which Express hands to the `GET` route) is
   * answered here, `204` when {@link preflight} would pass, and never reaches the handlers behind;
   * any other method goes on.
   */
  const answerHead: RequestHandler = (req, res, next) => {
    if (req.method !== 'HEAD') return next()
    preflight(req, res, () => {
      res.setHeader('Cache-Control', 'no-store')
      res.status(204).end()
    })
  }

  return Object.assign(acquire, { preflight, answerHead })
}

/**
 * How many host exports (`album.zip`, `best-of.zip`) one **account** may have open at once.
 *
 * Two, like the public gallery's archive: a host starting a second export while the first runs
 * is plausible (the album, then the favourites), a third is a script. Counted per account and not
 * per address because the route is behind a session, and a moderator invited by several clients
 * is one account whichever wifi it is on.
 */
const HOST_EXPORTS_PER_ACCOUNT = 2

/**
 * How many host exports the box serves at once, across every account.
 *
 * Four, the gallery's own figure, but **its own counter** and not the gallery's: sharing it would
 * let an anonymous holder of a public link fill the box's allowance and refuse every host's
 * export (and the reverse). Both read the same disk, so the worst case is eight archives, the
 * gallery's four and these four, each a sequential read of one photograph at a time.
 */
const HOST_EXPORTS_TOTAL = 4

/**
 * The concurrency bound the two host-side ZIP exports share: **build it once** (`server.ts`) and
 * hand the same instance to both routes, or each gets its own allowance and an account may hold
 * two of each.
 *
 * Mount it after `requireCapability`, which is what puts the account on the request; before that the key
 * would fall back to the address. The slot is released when the response closes, so a request the
 * use case then refuses (`404`, `409 highlight.empty`) gives it back at once.
 */
export const hostExportLimiter = ({
  perAccount = HOST_EXPORTS_PER_ACCOUNT,
  total = HOST_EXPORTS_TOTAL,
}: { readonly perAccount?: number; readonly total?: number } = {}): StreamLimiter =>
  streamConnectionLimiter({
    perClient: perAccount,
    total,
    key: accountKey,
    stallMs: DOWNLOAD_STALL_MS,
  })

// ------------------------------------------------------- upload concurrency --

/**
 * How long a `429 upload.busy` tells the client to wait (G3-06 / P4-10).
 *
 * Short on purpose, and nothing like the clip queue's `Retry-After`: a slot held by this
 * limiter is freed the moment one of the requests ahead of it finishes buffering, which
 * is seconds, not the queue's "about a minute". A longer value would have a guest's
 * client wait out time nobody needed.
 */
export const UPLOAD_BUSY_RETRY_AFTER_SECONDS = 2

/**
 * How many upload requests of one kind may be in flight at once, **process-wide**, and how
 * many of those one **event** may hold (G3-06 / P4-10; review S2). One instance is one
 * bucket: `server.ts` builds **two**, the photographs' (which the voice messages share) and
 * the clips', each sized by its own pair of settings.
 *
 * What the ceilings bound is what **arrives**: a socket and a staged file on disk each
 * (`MEDIA_ROOT/.uploads`), not the heap. A photograph is decoded from its staged file inside
 * the photograph gate of `uploadPhotos` (`MAX_CONCURRENT_PHOTO_PROCESSING`, 2 by default), so
 * the photo slots no longer multiply the decodes: a request that holds a slot may wait for
 * its turn at that gate, and a photograph that waits holds nothing in the heap. A clip is
 * read from its staged file once, up to `MAX_CLIP_BYTES`, at the end of the request. So the
 * worst case in memory is the gate times a photograph being decoded plus the clip slots times
 * `MAX_CLIP_BYTES` (`compose.yaml` does that arithmetic). A slot is held far longer than the
 * heap is — a clip takes minutes to arrive — which is why a clip does not take a photograph's.
 *
 * **Mounted after `requireGuest`** (review S2). It used to sit before it, so a request with
 * no token at all, or a free token from `/join`, could hold a slot for as long as it cared to
 * keep a socket open. A slot is now taken by a request that has proven a guest of a real
 * event, and is counted against that event: `perEvent` is how many one event may hold, so
 * one event's slow phones (or one guest sending a body a byte at a time) leave the other
 * events at least `max - perEvent` slots. The check is still before multer reads a byte.
 * Both ceilings answer the same `429 upload.busy`: to the guest it is the same condition.
 *
 * The per-minute limiters stay one bucket for both routes (a guest sending a photo and a clip
 * is one guest); this one is split, because a slot is not a rate: a clip in flight for five
 * minutes must not answer `429 upload.busy` to the photographs. Counted rather than
 * rate-limited for the same reason {@link streamConnectionLimiter} is — what this bounds is concurrent memory
 * held, not a count per minute — and a slot is released when the response closes,
 * whichever way the request ended: accepted, refused downstream, failed, or cut off by
 * {@link uploadBodyDeadline}.
 *
 * **One guest holds only some of their event's places** (`placesPerGuest`), so one phone cannot
 * keep the others of the room from sending. Same refusal, same `429 upload.busy`.
 */
export interface UploadConcurrencyLimits {
  /** The process-wide ceiling: what bounds memory. */
  readonly max: number
  /** The most one event may hold. Never above `max` (the configuration refuses that). */
  readonly perEvent: number
}

/**
 * The limiter, and a plain read of how many slots it holds right now (`inUse`), for the operator's
 * server monitor (spec 44). The read takes no slot and changes nothing.
 */
export type UploadConcurrencyLimiter = RequestHandler & { readonly inUse: () => number }

export const uploadConcurrencyLimiter = ({
  max,
  perEvent,
}: UploadConcurrencyLimits): UploadConcurrencyLimiter => {
  let inFlight = 0
  const heldByEvent = new Map<string, number>()
  const heldByGuest = new Map<string, number>()

  const handler: RequestHandler = (req, res, next) => {
    const eventId = req.context.event?.id
    if (eventId === undefined) {
      // Not reachable behind `requireGuest`, which sets it; failing closed is what keeps a
      // route mounted in the wrong order from taking a slot for nobody.
      sendError(res, DomainError.unauthenticated('auth.required'))
      return
    }

    const held = heldByEvent.get(eventId) ?? 0
    // Absent on the host's uploads (logo, venue photograph), which have no guest to count.
    const guestId = req.context.guest?.guest.id
    const heldByThisGuest = guestId === undefined ? 0 : (heldByGuest.get(guestId) ?? 0)
    const full = inFlight >= max || held >= perEvent
    if (full || heldByThisGuest >= placesPerGuest(perEvent)) {
      if (!full) res.locals[OWN_SHARE_REFUSAL] = true
      sendError(
        res,
        DomainError.rateLimited('upload.busy', {
          retryAfterSeconds: UPLOAD_BUSY_RETRY_AFTER_SECONDS,
        }),
      )
      return
    }

    inFlight += 1
    heldByEvent.set(eventId, held + 1)
    if (guestId !== undefined) heldByGuest.set(guestId, heldByThisGuest + 1)
    let released = false
    const release = (): void => {
      // `close` is the only event wired below, and today's Express/Node fires it once
      // per response — so this guard is not live against today's wiring. It is here for
      // the same reason `streamConnectionLimiter` carries it: a second call to
      // `release` (`close` firing again, or a future change that also wires `finish`)
      // must free the slot once, not twice, or the ceiling drifts upwards over a
      // long-running process and silently admits more than `max` at once. Proven
      // directly by the "never double-releases" test below, which emits `close` twice
      // on a fake response rather than relying on a real socket to do it.
      if (released) return
      released = true
      inFlight -= 1
      // Dropped rather than left at zero: one key per event currently uploading.
      const current = heldByEvent.get(eventId) ?? 0
      if (current <= 1) heldByEvent.delete(eventId)
      else heldByEvent.set(eventId, current - 1)
      if (guestId === undefined) return
      const own = heldByGuest.get(guestId) ?? 0
      if (own <= 1) heldByGuest.delete(guestId)
      else heldByGuest.set(guestId, own - 1)
    }

    res.on('close', release)
    next()
  }

  return Object.assign(handler, { inUse: () => inFlight })
}

/**
 * The deadline for a whole upload body to arrive (review S2).
 *
 * `server.requestTimeout` (`main/serverTimeouts.ts`) is this deadline plus a margin, so
 * it is only the backstop: it bounds how long a request takes to *arrive*, never a
 * response, and it fires later than this on these routes, so this answer, in the API's
 * error shape, speaks first. With the slot counter a body sent a byte a minute would hold
 * a slot for as long as the socket stayed open; this deadline frees it, on the two routes
 * that read a body of that size.
 *
 * Mounted right after {@link uploadConcurrencyLimiter}, so the clock starts when a slot
 * is taken and covers the body, which is what the slot is held for. If the body has not
 * been fully received when it runs out: `408 upload.timedOut`, `Connection: close`, which makes Node
 * end the socket once the answer is flushed. A keep-alive client (a browser, the proxy)
 * would otherwise leave the connection open, multer would go on buffering the rest of the
 * body behind a slot that was just given back, and a body completing late would be stored
 * for a request the client was told had failed. The slot goes with the response's `close`,
 * like every other way out. A body that arrived in time is left alone (`req.complete`), so
 * the work after it (the decode, the transcode queue) is never cut off.
 *
 * **A body that stops arriving does not wait for that deadline**: below the pace of
 * `transferPace.ts` it gets the same answer at once, so a phone that left the Wi-Fi gives its
 * place back after a minute. A slow one that keeps sending has the whole deadline.
 *
 * At least the same ten minutes is also what Caddy's `read_body` has to be (infra), or the proxy
 * would cut a slow phone off before this does.
 */
export const uploadBodyDeadline =
  (timeoutMs: number): RequestHandler =>
  (req, res, next) => {
    const giveUp = (): void => {
      if (req.complete || res.headersSent) return
      res.setHeader('Connection', 'close')
      sendError(res, DomainError.timedOut('upload.timedOut'))
    }
    const timer = setTimeout(giveUp, timeoutMs)
    // A pending deadline must never be what keeps the process alive at shutdown.
    timer.unref()
    const unwatch = watchUpload(req, res, giveUp)

    res.once('close', () => {
      clearTimeout(timer)
      unwatch()
    })
    next()
  }
