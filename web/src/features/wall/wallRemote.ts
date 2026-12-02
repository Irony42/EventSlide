import type { WallRemoteDto } from '../../lib/api/dto'

/**
 * What the wall remote control says at one instant of the **server's** clock (spec 40, §6).
 *
 * Pure and derived, like `announcementLayers.ts`: the same answer and the same `nowMs` give the
 * same view on every projector, whatever its own clock says. A deadline belongs to the state after
 * it: at `until` the featuring is over, at `qrHiddenUntil` the card is back. The pause has no
 * deadline at all, because the host's decision (no automatic resume) is that a paused wall stays
 * paused until somebody resumes it.
 */
export interface WallRemoteView {
  /** Every projector is held still: the host's, not this screen's own Space. */
  readonly paused: boolean
  /** The photograph the room is shown full screen, with the server instant it ends at. */
  readonly featured: { readonly photoId: string; readonly untilMs: number } | null
  /** The join card is put away for every screen. */
  readonly qrHidden: boolean
  /** The next server instant a deadline passes, or `null`: the one timer of the derivation. */
  readonly nextChangeMs: number | null
}

const NONE: WallRemoteView = { paused: false, featured: null, qrHidden: false, nextChangeMs: null }

/** An instant that does not parse is no instant: a deadline nobody can read is not one to obey. */
const instantOf = (iso: string | null | undefined): number | null => {
  if (iso === null || iso === undefined) return null
  const ms = Date.parse(iso)
  return Number.isNaN(ms) ? null : ms
}

export const wallRemoteAt = (remote: WallRemoteDto | undefined, nowMs: number): WallRemoteView => {
  if (remote === undefined) return NONE

  const untilMs = remote.featured === null ? null : instantOf(remote.featured.until)
  const qrUntilMs = instantOf(remote.qrHiddenUntil)

  const featured =
    remote.featured !== null && untilMs !== null && nowMs < untilMs
      ? { photoId: remote.featured.photoId, untilMs }
      : null
  const qrHidden = qrUntilMs !== null && nowMs < qrUntilMs

  const upcoming = [featured === null ? null : untilMs, qrHidden ? qrUntilMs : null].filter(
    (ms): ms is number => ms !== null,
  )

  return {
    paused: remote.paused,
    featured,
    qrHidden,
    nextChangeMs: upcoming.length === 0 ? null : Math.min(...upcoming),
  }
}
