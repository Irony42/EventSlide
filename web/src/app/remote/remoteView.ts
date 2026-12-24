import { announcementWindowPhaseAt } from '../../features/wall/announcementPhase'
import { wallRemoteAt } from '../../features/wall/wallRemote'
import { isHostMoment, isWallMomentKind, MOMENTS, type HostMomentKind } from '../../lib/wallMoments'
import type {
  AnnouncementDto,
  AnnouncementKind,
  HostChallengeResponse,
  WallRemoteDto,
  WallRemoteResponseDto,
} from '../../lib/api/dto'

/**
 * What the remote page says and offers at one instant of the **server's** clock (spec 40, §2.1).
 *
 * Pure: the page hands it what it read and the server's "now", and draws what comes back. Every
 * deadline is judged here, on the server's instant, so a phone whose clock is minutes off still
 * counts the same seconds as the projectors (`wallRemoteAt` is the rule the wall obeys too).
 */

/** The lengths a featuring may last, in seconds, as the server accepts them (`wallRemote.durationInvalid`). */
export const FEATURE_SECONDS = [15, 30, 60, 600] as const
export type FeatureSeconds = (typeof FEATURE_SECONDS)[number]
export const DEFAULT_FEATURE_SECONDS: FeatureSeconds = 30

/** How many photographs the grid offers, to take off the screen or to put in front. */
export const FEATURED_GRID_COUNT = 12

/**
 * How many the page reads: more than it draws, so that a photograph newer ones pushed out of the grid
 * while its sheet is open is told from one somebody took off.
 */
export const FEATURED_READ_COUNT = 60

/** What the status banner says: every state that holds, in the order a host most needs it. */
export type BannerLine =
  | { readonly kind: 'featured'; readonly photoId: string; readonly untilMs: number }
  | { readonly kind: 'paused'; readonly sinceMs: number | null }
  | { readonly kind: 'qrHidden'; readonly untilMs: number }
  | { readonly kind: 'running' }

export const bannerLinesOf = (
  remote: (WallRemoteDto & { readonly pausedAt?: string | null }) | null,
  nowMs: number,
  /** A running challenge brings the join card back, remote hiding included: the banner must not say it is hidden. */
  cardForcedVisible = false,
): readonly BannerLine[] => {
  if (remote === null) return []
  const view = wallRemoteAt(remote, nowMs)
  const lines: BannerLine[] = []
  if (view.featured !== null) {
    lines.push({ kind: 'featured', photoId: view.featured.photoId, untilMs: view.featured.untilMs })
  }
  if (view.paused) {
    const since = remote.pausedAt == null ? Number.NaN : Date.parse(remote.pausedAt)
    lines.push({ kind: 'paused', sinceMs: Number.isNaN(since) ? null : since })
  }
  if (view.qrHidden && !cardForcedVisible && remote.qrHiddenUntil !== null) {
    lines.push({ kind: 'qrHidden', untilMs: Date.parse(remote.qrHiddenUntil) })
  }
  return lines.length === 0 ? [{ kind: 'running' }] : lines
}

/** The next server instant a deadline passes (the featuring's end, the card's return), or `null`. */
export const nextDeadlineMs = (remote: WallRemoteDto | null, nowMs: number): number | null =>
  remote === null ? null : wallRemoteAt(remote, nowMs).nextChangeMs

/**
 * The join card block's three truths: the host's own hiding, a challenge that forces the card back
 * (the wall shows it while one runs, remote hiding included), and the durable setting that already
 * took it away (the owner's, in the settings).
 */
export type QrBlock =
  | { readonly kind: 'settingOff' }
  | { readonly kind: 'challenge' }
  | { readonly kind: 'hidden' }
  | { readonly kind: 'shown' }

export const qrBlockOf = (input: {
  readonly qrSettingVisible: boolean
  readonly remote: WallRemoteDto | null
  readonly challenge: HostChallengeResponse | null
  readonly nowMs: number
}): QrBlock => {
  if (!input.qrSettingVisible) return { kind: 'settingOff' }
  const challengeEnds =
    input.challenge?.challenge?.state === 'running'
      ? Date.parse(input.challenge.challenge.endsAt)
      : Number.NaN
  if (!Number.isNaN(challengeEnds) && input.nowMs < challengeEnds) return { kind: 'challenge' }
  if (input.remote !== null && wallRemoteAt(input.remote, input.nowMs).qrHidden) {
    return { kind: 'hidden' }
  }
  return { kind: 'shown' }
}

/**
 * The moment block of the remote: the button of the ambiance's host moment, or nothing.
 *
 * `null` (no block at all) when the server offers none: the setting is off, or the ambiance has no
 * moment for the host to launch. While it plays the button stays and is disabled, with the time left
 * as its short reason (the server answers a second launch with no restart, so a touch would do nothing).
 */
export interface MomentBlock {
  readonly kind: HostMomentKind
  readonly lengthSeconds: number
  /** The server instant it ends at while it plays, else `null`. */
  readonly playingUntilMs: number | null
}

export const momentBlockOf = (
  remote: Pick<WallRemoteResponseDto, 'momentOffer' | 'moment'> | null,
  nowMs: number,
): MomentBlock | null => {
  const offer = remote?.momentOffer ?? null
  if (
    remote === null ||
    offer === null ||
    !isWallMomentKind(offer.kind) ||
    !isHostMoment(offer.kind)
  )
    return null
  const until =
    remote.moment !== null && remote.moment.kind === offer.kind
      ? Date.parse(remote.moment.until)
      : Number.NaN
  const playing = !Number.isNaN(until) && nowMs < until
  return {
    kind: offer.kind,
    lengthSeconds: offer.lengthSeconds > 0 ? offer.lengthSeconds : MOMENTS[offer.kind].shownSeconds,
    playingUntilMs: playing ? until : null,
  }
}

export interface RunningAnnouncement {
  readonly item: AnnouncementDto
  readonly phase: 'counting' | 'showing'
  /** Time to the end (showing) or to the card (counting), for the line under its text. */
  readonly remainingMs: number
}

export interface AnnouncementsView {
  /** Counting down or showing, soonest first: each can be cut. */
  readonly running: readonly RunningAnnouncement[]
  /** The next three that have not started, with whether each may be launched now. */
  readonly next: readonly { readonly item: AnnouncementDto; readonly blocked: boolean }[]
}

const windowOf = (row: AnnouncementDto) => ({
  atMs: Date.parse(row.at),
  durationSeconds: row.durationSeconds,
  countdownSeconds: row.countdownSeconds,
  endedAtMs: row.endedAt == null ? null : Date.parse(row.endedAt),
})

/**
 * "Lancer maintenant" is refused only while an announcement **of the same kind** is on screen
 * (`announcement.showing`): a discreet text and a card are two layers and do not collide.
 * A countdown does not count as showing.
 */
export const announcementsViewOf = (
  items: readonly AnnouncementDto[],
  nowMs: number,
): AnnouncementsView => {
  const running: RunningAnnouncement[] = []
  const upcoming: AnnouncementDto[] = []
  const showingKinds = new Set<AnnouncementKind>()
  for (const item of items) {
    const phase = announcementWindowPhaseAt(windowOf(item), nowMs)
    if (phase.phase === 'counting' || phase.phase === 'showing') {
      running.push({ item, phase: phase.phase, remainingMs: phase.remainingMs })
      if (phase.phase === 'showing') showingKinds.add(item.kind)
    } else if (phase.phase === 'upcoming') {
      upcoming.push(item)
    }
  }
  running.sort((a, b) => Date.parse(a.item.at) - Date.parse(b.item.at))
  upcoming.sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
  return {
    running,
    next: upcoming.slice(0, 3).map((item) => ({ item, blocked: showingKinds.has(item.kind) })),
  }
}

/** The photographs the grid offers: published, shown for real (no rehearsal), newest first, twelve. */
export const gridPhotosOf = <T extends { readonly status: string; readonly isTest?: true }>(
  items: readonly T[],
): readonly T[] =>
  items
    .filter((item) => item.status === 'published' && item.isTest !== true)
    .slice(0, FEATURED_GRID_COUNT)
