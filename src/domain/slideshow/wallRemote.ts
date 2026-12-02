import { DomainError } from '../shared/errors'
import type { PhotoId } from '../shared/ids'
import { err, ok, type Result } from '../shared/result'

/**
 * What the remote control holds of an event's wall (spec 40, ADR 0023): a pause, one featured
 * photograph and a hidden QR card, all of them **server state**, so that every projector in the
 * room obeys the same hand.
 *
 * Pure: instants are milliseconds since the epoch, the clock is an argument, nothing ticks.
 *
 * - **The pause has no expiry.** A wall that was paused stays paused until someone resumes it (Pierre,
 *   02/12): an oblivious timer that restarted the slideshow in the middle of the speeches would be the
 *   worse surprise. `wallRemoteAt` says since when, so a forgotten pause shows.
 * - **The featured photograph and the hidden QR card are "until" instants.** They put themselves out
 *   and a restart changes nothing. Like the phases of an announcement, **a deadline belongs to the
 *   next state**: at `untilMs` itself the photograph is no longer featured and the card is back.
 */

/** The featured photograph: which one, and until when. */
export interface FeaturedPhoto {
  readonly photoId: PhotoId
  readonly untilMs: number
}

/** The stored state. All `null` is "the wall does what it always does". */
export interface WallRemoteState {
  /** When the remote pause began; `null` when the wall is not paused from the remote. */
  readonly pausedAtMs: number | null
  readonly featured: FeaturedPhoto | null
  readonly qrHiddenUntilMs: number | null
}

/** What a reader at one instant is told: expired parts are gone. */
export interface WallRemoteView {
  readonly paused: boolean
  /** Present while `paused`. */
  readonly pausedSinceMs?: number
  readonly featured: FeaturedPhoto | null
  readonly qrHidden: boolean
  /** Present while `qrHidden`. */
  readonly qrHiddenUntilMs?: number
}

export const EMPTY_WALL_REMOTE: WallRemoteState = {
  pausedAtMs: null,
  featured: null,
  qrHiddenUntilMs: null,
}

/** The durations a photograph may be featured for, in seconds: 15 s, 30 s, 1 min and the 10 min ceiling. */
export const FEATURE_SECONDS: readonly number[] = [15, 30, 60, 600]

/** How long a hidden QR card stays hidden: ten minutes, then it comes back by itself. */
export const QR_HIDDEN_MS = 10 * 60_000

/**
 * The state at `nowMs`. The featured photograph and the QR card are judged at the instant asked
 * (`nowMs < untilMs`: the deadline itself is already the next state); the pause is not judged at all.
 */
export const wallRemoteAt = (state: WallRemoteState, nowMs: number): WallRemoteView => {
  const featured = state.featured !== null && nowMs < state.featured.untilMs ? state.featured : null
  const qrHidden = state.qrHiddenUntilMs !== null && nowMs < state.qrHiddenUntilMs

  return {
    paused: state.pausedAtMs !== null,
    ...(state.pausedAtMs === null ? {} : { pausedSinceMs: state.pausedAtMs }),
    featured,
    qrHidden,
    ...(qrHidden && state.qrHiddenUntilMs !== null
      ? { qrHiddenUntilMs: state.qrHiddenUntilMs }
      : {}),
  }
}

/**
 * Pauses every wall. **No effect when already paused**: two people pressing at once leave the start of
 * the first, and the button shows the state the server holds, not the one a hand believes it set.
 */
export const pause = (state: WallRemoteState, nowMs: number): WallRemoteState =>
  state.pausedAtMs === null ? { ...state, pausedAtMs: nowMs } : state

export const resume = (state: WallRemoteState): WallRemoteState => ({ ...state, pausedAtMs: null })

/**
 * Puts `photoId` on every wall for `seconds` (15, 30, 60 or 600), replacing whatever was featured: one
 * photograph at a time. Any other duration is `400 wallRemote.durationInvalid`.
 */
export const featureFor = (
  state: WallRemoteState,
  photoId: PhotoId,
  seconds: number,
  nowMs: number,
): Result<WallRemoteState, DomainError> =>
  FEATURE_SECONDS.includes(seconds)
    ? ok({ ...state, featured: { photoId, untilMs: nowMs + seconds * 1000 } })
    : err(DomainError.invalid('wallRemote.durationInvalid', { allowed: FEATURE_SECONDS.join(',') }))

export const unfeature = (state: WallRemoteState): WallRemoteState => ({
  ...state,
  featured: null,
})

/**
 * Hides the QR card on every wall for {@link QR_HIDDEN_MS}. **No effect while it is already hidden**
 * (the button then offers "Montrer"): a double tap changes nothing, and the ten minutes are not
 * quietly extended.
 */
export const hideQrFor = (state: WallRemoteState, nowMs: number): WallRemoteState =>
  state.qrHiddenUntilMs !== null && nowMs < state.qrHiddenUntilMs
    ? state
    : { ...state, qrHiddenUntilMs: nowMs + QR_HIDDEN_MS }

export const showQr = (state: WallRemoteState): WallRemoteState => ({
  ...state,
  qrHiddenUntilMs: null,
})
