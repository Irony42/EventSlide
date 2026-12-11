/**
 * When a script moment plays, derived from a clock: the date moments (Halloween, Saint-Valentin) from the
 * wall machine's local midnight, the host's from the remote's « playing until ». Pure: no timer, no DOM.
 *
 * The answer is a **window** (`startMs`, `lengthMs`): the script plays itself from the offset the wall
 * is at when it mounts, so a screen opened mid-moment joins it where it is, and every projector of a
 * room plays a host moment from the same server instant.
 */
import type { WallRemoteDto } from '../../../lib/api/dto'
import { IDLE_RECHECK_MS, localPartsOf, offsetAround, type LocalReader } from '../midnightMoment'
import {
  hostMomentOf,
  MOMENTS,
  type DateScriptKind,
  type HostMomentKind,
  type ScriptMomentKind,
} from '../../../lib/wallMoments'

export interface MomentWindow {
  readonly kind: ScriptMomentKind
  /** The instant the moment began, on the clock the schedule was asked on. */
  readonly startMs: number
  readonly lengthMs: number
}

export interface WindowSchedule {
  readonly window: MomentWindow | null
  /** Milliseconds until the answer can change. Never below 1, never above `IDLE_RECHECK_MS`. */
  readonly wakeInMs: number
}

const clampWake = (ms: number): number => Math.min(Math.max(1, ms), IDLE_RECHECK_MS)

/**
 * The window of a date moment at `nowMs`, read on the machine's local clock (`read`).
 * Open on `[-lead, length - lead)` around the local midnight that ends the named day.
 */
export const dateWindowAt = (
  nowMs: number,
  kind: DateScriptKind,
  read: LocalReader = localPartsOf,
): WindowSchedule => {
  const { leadMs, lengthMs } = MOMENTS[kind]
  const found = offsetAround(kind, read(nowMs), nowMs)
  if (found === null) return { window: null, wakeInMs: IDLE_RECHECK_MS }
  const elapsed = found.offsetMs + leadMs
  if (elapsed >= 0 && elapsed < lengthMs) {
    return {
      window: { kind, startMs: nowMs - elapsed, lengthMs },
      wakeInMs: clampWake(lengthMs - elapsed),
    }
  }
  // Before the window tonight: wake at its first millisecond. After it: nothing more to wait for today.
  return { window: null, wakeInMs: elapsed < 0 ? clampWake(-elapsed) : IDLE_RECHECK_MS }
}

/** An instant that does not parse is no instant. */
const instantOf = (iso: string): number | null => {
  const ms = Date.parse(iso)
  return Number.isNaN(ms) ? null : ms
}

/**
 * The window of the host's moment at the server's `nowMs`: the one the remote says plays, provided it is
 * the moment of **this** ambiance (a kind left over from another ambiance plays nothing) and its
 * deadline has not passed. A deadline belongs to the state after it.
 */
export const hostWindowAt = (
  ambiance: string | null | undefined,
  moment: WallRemoteDto['moment'] | undefined,
  nowMs: number,
): WindowSchedule => {
  const kind: HostMomentKind | null = hostMomentOf(ambiance)
  if (kind === null || moment === null || moment === undefined || moment.kind !== kind) {
    return { window: null, wakeInMs: IDLE_RECHECK_MS }
  }
  const startMs = instantOf(moment.startedAt)
  const untilMs = instantOf(moment.until)
  if (startMs === null || untilMs === null || nowMs >= untilMs) {
    return { window: null, wakeInMs: IDLE_RECHECK_MS }
  }
  return {
    window: { kind, startMs, lengthMs: Math.min(MOMENTS[kind].lengthMs, untilMs - startMs) },
    wakeInMs: clampWake(untilMs - nowMs),
  }
}
