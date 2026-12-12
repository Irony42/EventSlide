import { DomainError } from '../shared/errors'
import type { PhotoId } from '../shared/ids'
import { err, ok, type Result } from '../shared/result'
import { hostMomentKindOf, startMoment, type PlayingMoment } from './wallMoment'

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
 * - **The featured photograph, the hidden QR card and the host's moment are "until" instants.** They put themselves out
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
  /** The moment the host launched ('Vive les mariés'...) and the instant it is over; `null` when none. */
  readonly moment: PlayingMoment | null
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
  /** The host's moment, while it plays (`nowMs < untilMs`); `null` otherwise. */
  readonly moment: PlayingMoment | null
}

export const EMPTY_WALL_REMOTE: WallRemoteState = {
  pausedAtMs: null,
  featured: null,
  qrHiddenUntilMs: null,
  moment: null,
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
  const moment = state.moment !== null && nowMs < state.moment.untilMs ? state.moment : null

  return {
    paused: state.pausedAtMs !== null,
    ...(state.pausedAtMs === null ? {} : { pausedSinceMs: state.pausedAtMs }),
    featured,
    qrHidden,
    moment,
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

/**
 * Launches the host's moment of `ambiance` on every wall (« Vive les mariés », « Tournée générale »...).
 * Refused, in this order, with `409 wallRemote.momentDisabled` when the host switched moments off for
 * the event, then `409 wallRemote.noMoment` when the ambiance has no moment of the host's to launch
 * (`eventslide`, `champs`, `custom`, and the date-driven ones: Minuit, Veillée, Sortilège, Billet doux).
 * **No effect while the same moment is playing**: a double tap neither restarts it nor stretches it;
 * the deadline is the next state, so at `untilMs` itself it may be launched again. A stored moment of
 * another kind (the host changed the ambiance while it played) is not playing any more: the new one
 * starts at once, in its place.
 */
export const launchMoment = (
  state: WallRemoteState,
  ambiance: string,
  enabled: boolean,
  nowMs: number,
): Result<WallRemoteState, DomainError> => {
  if (!enabled) return err(DomainError.conflict('wallRemote.momentDisabled'))
  const kind = hostMomentKindOf(ambiance)
  if (kind === null) return err(DomainError.conflict('wallRemote.noMoment', { ambiance }))
  if (state.moment !== null && state.moment.kind === kind && nowMs < state.moment.untilMs) {
    return ok(state)
  }
  return ok({ ...state, moment: startMoment(kind, nowMs) })
}

/** Ends the moment at once (the host's « Arrêter »). */
export const endMoment = (state: WallRemoteState): WallRemoteState => ({ ...state, moment: null })

/**
 * The moment a reader is told plays, from the one `wallRemoteAt` kept: **none while the host has
 * moments off** (switching them off ends the stored one, see `updateEventSettings`), and **none of
 * another ambiance's** (the host changed the ambiance while it played: the walls wear the new one, and
 * a stranger's greeting under it is not what anybody launched).
 */
export const momentShownFor = (
  moment: PlayingMoment | null,
  ambiance: string,
  enabled: boolean,
): PlayingMoment | null =>
  enabled && moment !== null && moment.kind === hostMomentKindOf(ambiance) ? moment : null
