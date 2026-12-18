/**
 * Where a signup request came from (the "Create your wall" line, 17/12): a **closed** list of three constant
 * strings. Nothing derived from an event, a slug, a join code, a gallery or invitation token, or a guest
 * ever becomes an origin: a link says which kind of page it sits on and nothing more. Anything else, a
 * stale link, a tampered one, no `from` at all, is `direct`.
 */
export const SIGNUP_ORIGINS = ['gallery', 'invitation', 'feed'] as const

export type SignupOrigin = (typeof SIGNUP_ORIGINS)[number]

export const isSignupOrigin = (value: unknown): value is SignupOrigin =>
  typeof value === 'string' && (SIGNUP_ORIGINS as readonly string[]).includes(value)

/** What the operator's card reports on, in this order: the three origins, then the requests that have none. */
export const SIGNUP_ORIGIN_BUCKETS = [...SIGNUP_ORIGINS, 'direct'] as const

export type SignupOriginBucket = (typeof SIGNUP_ORIGIN_BUCKETS)[number]

/** The bucket a request is counted in: a request with no origin is `direct`. */
export const bucketOf = (origin: SignupOrigin | null): SignupOriginBucket => origin ?? 'direct'

/** The recent period the operator's card reports next to "since the start": the last 30 UTC days, today included. */
export const SIGNUP_ORIGIN_RECENT_DAYS = 30

/** The UTC calendar day a counter is kept under: `YYYY-MM-DD`. */
export const signupCountDay = (at: Date): string => at.toISOString().slice(0, 10)

/**
 * The last counter day that is **not** in the recent period: a day counts as recent when it sorts after this
 * one. Today and the 29 days before it are recent; the 30th day back (the 31st counting today) is not.
 */
export const signupRecentCutoffDay = (now: Date): string =>
  signupCountDay(new Date(now.getTime() - SIGNUP_ORIGIN_RECENT_DAYS * 24 * 60 * 60 * 1000))

/** What one origin collected over one period: requests made, and accounts they went on to open. */
export interface SignupOriginFigures {
  readonly requested: number
  readonly opened: number
}

/** One line of the operator's card. Numbers only: no address, no id, no event. */
export interface SignupOriginCount {
  readonly origin: SignupOriginBucket
  readonly last30: SignupOriginFigures
  readonly allTime: SignupOriginFigures
}
