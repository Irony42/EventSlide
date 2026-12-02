import type { PhotoStatus } from '../photos/photoStatus'

/**
 * The rehearsal, "Tester mon événement" (spec 38, ADR 0022): a real photograph, sent by the real
 * path and then erased. This module is its clock and its states, in pure functions.
 */

/** How long a rehearsal lasts. A constant, as the spec asks: past it the host starts another. */
export const TEST_SESSION_MS = 20 * 60 * 1000

/** How many rehearsals a host may start in an hour, per event. */
export const TEST_SESSIONS_PER_HOUR = 5

/**
 * The worst time a rehearsal's photograph can stay in the database: its twenty minutes, then one
 * tick of the scheduler that erases what has expired. Said in the ADR and held by a test.
 */
export const TEST_SWEEP_INTERVAL_MS = 60 * 1000

export const testSessionExpiry = (now: Date): Date => new Date(now.getTime() + TEST_SESSION_MS)

export interface TestSession {
  readonly expiresAt: Date
}

/**
 * Whether a session is still open. It ends **at** its expiry, not a millisecond after: the bound
 * is exclusive, so a token presented at the very instant it expires is refused.
 */
export const isTestSessionOpen = (session: TestSession | null, now: Date): boolean =>
  session !== null && session.expiresAt.getTime() > now.getTime()

export const TEST_STATES = [
  'none',
  'waiting',
  'pending',
  'published',
  'rejected',
  'onWall',
] as const

export type TestState = (typeof TEST_STATES)[number]

export interface TestFacts {
  readonly session: TestSession | null
  readonly now: Date
  /** The rehearsal's photograph, when one was sent and still stands. */
  readonly photo: { readonly status: PhotoStatus; readonly createdAt: Date } | null
  /** The last time the wall served a rehearsal photograph, or `null`. */
  readonly wallServedAt: Date | null
}

/**
 * Where the rehearsal stands, for the page that follows it live.
 *
 * `onWall` is the server's own observation: the wall served **this** photograph (its date is not
 * before the photograph's own), not that someone said they saw it. An earlier rehearsal's date
 * therefore does not stand for a later photograph. A photograph the host hid is read as refused:
 * either way it will not reach the wall.
 */
export const testState = ({ session, now, photo, wallServedAt }: TestFacts): TestState => {
  if (!isTestSessionOpen(session, now)) return 'none'
  if (photo === null) return 'waiting'
  if (photo.status === 'pending') return 'pending'
  if (photo.status !== 'published') return 'rejected'
  return wallServedAt !== null && wallServedAt.getTime() >= photo.createdAt.getTime()
    ? 'onWall'
    : 'published'
}
