import { useEffect, useState } from 'react'
import {
  frameAtOffset,
  IDLE_RECHECK_MS,
  MOMENT_TIMING,
  momentAt,
  momentLengthMs,
  rehearsalYear,
  type MomentFrame,
  type MomentKind,
} from '../midnightMoment'

/** The longest a `setTimeout` can be asked to wait (a signed 32-bit number of milliseconds). */
const MAX_TIMEOUT_MS = 2_147_483_647

/** This machine's own clock, which a server re-sync never moves (the rehearsal is timed on it). */
const machineNow = (): number => Date.now()

export interface MidnightMomentInput {
  /** The moment the ambiance wears, or `null` (any other ambiance). */
  readonly kind: MomentKind | null
  /** The server's time now (this machine's clock plus the offset of the last read). */
  readonly now: () => number
  /** False while the slideshow is frozen or paused: the moment never plays then. */
  readonly enabled: boolean
  /** `?moment=essai`: play the whole moment once, now. Display only, nothing is sent anywhere. */
  readonly rehearse: boolean
}

/**
 * The frame of the midnight moment to draw now, or `null`.
 *
 * Derived on every render from the clock, like `useWallAnnouncements`: nothing is counted. One
 * `setTimeout`, replaced at each boundary, makes a render happen when the frame changes; a hidden tab
 * throttles timers, so coming back to the foreground renders again. A rehearsal measures from its own
 * start on this machine's clock (it is a try-out, not an appointment), plays once, and starts over if
 * the wall was paused meanwhile.
 */
export const useMidnightMoment = ({
  kind,
  now,
  enabled,
  rehearse,
}: MidnightMomentInput): MomentFrame | null => {
  const [tick, setTick] = useState(0)
  const [rehearsalStart, setRehearsalStart] = useState<number | null>(null)
  const active = enabled && kind !== null

  useEffect(() => {
    // The rehearsal starts when the wall first can play it, which only an effect can tell.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (active && rehearse && rehearsalStart === null) setRehearsalStart(machineNow())
    // A paused or frozen wall forgets the try-out: it starts again from the beginning when it can play.
    if (!active && rehearsalStart !== null) setRehearsalStart(null)
  }, [active, rehearse, rehearsalStart])

  let frame: MomentFrame | null = null
  let wakeInMs = IDLE_RECHECK_MS
  if (active && kind !== null) {
    if (rehearse) {
      if (rehearsalStart !== null) {
        // The wall clock (`now`) is re-synced with the server at every read and may step back: a try-out
        // is timed on this machine's own clock, and never runs before its start.
        const elapsed = Math.max(0, machineNow() - rehearsalStart)
        frame = frameAtOffset(
          kind,
          elapsed - MOMENT_TIMING[kind].leadMs,
          rehearsalYear(machineNow()),
        )
        wakeInMs = frame === null ? MAX_TIMEOUT_MS : frame.nextChangeMs
        if (frame === null && elapsed < momentLengthMs(kind)) wakeInMs = 1
      } else wakeInMs = MAX_TIMEOUT_MS
    } else {
      const schedule = momentAt(now(), kind)
      frame = schedule.frame
      wakeInMs = schedule.wakeInMs
    }
  }

  useEffect(() => {
    if (!active) return undefined
    const timer = window.setTimeout(
      () => setTick((count) => count + 1),
      Math.min(Math.max(1, wakeInMs), MAX_TIMEOUT_MS),
    )
    return () => window.clearTimeout(timer)
    // `tick` re-arms a timer that fired a hair before the boundary.
  }, [active, wakeInMs, tick, frame?.step, frame?.digit, frame?.clock])

  useEffect(() => {
    if (!active) return undefined
    const onVisible = () => {
      if (document.visibilityState === 'visible') setTick((count) => count + 1)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [active])

  return frame
}
