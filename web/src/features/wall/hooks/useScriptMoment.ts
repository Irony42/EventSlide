import { useEffect, useState } from 'react'
import type { WallRemoteDto } from '../../../lib/api/dto'
import { IDLE_RECHECK_MS } from '../midnightMoment'
import {
  isHostMoment,
  isScriptMoment,
  MOMENTS,
  wallMomentOf,
  type DateScriptKind,
} from '../../../lib/wallMoments'
import { dateWindowAt, hostWindowAt, type MomentWindow } from '../moments/schedule'

/** The longest a `setTimeout` can be asked to wait (a signed 32-bit number of milliseconds). */
const MAX_TIMEOUT_MS = 2_147_483_647

/** This machine's own clock, which a server re-sync never moves (a rehearsal is timed on it). */
const machineNow = (): number => Date.now()

export interface ScriptMomentInput {
  /** The wall's ambiance key (`null` when the wall wears no effects). */
  readonly ambiance: string | null
  /** The server's time now (this machine's clock plus the offset of the last read). */
  readonly now: () => number
  /** The remote's moment, as the wall read it (`null` or absent when none plays). */
  readonly remoteMoment: WallRemoteDto['moment'] | undefined
  /** The date moments (Halloween, Saint-Valentin) may play by themselves: the setting is on, the wall runs. */
  readonly byDate: boolean
  /** The host's moments may play: the setting is on, the wall is not frozen. A paused wall plays them: the host asked. */
  readonly fromHost: boolean
  /** `?moment=essai`: play it once, now, whatever the date and the setting. Display only. */
  readonly rehearse: boolean
}

interface Rehearsal {
  readonly machineMs: number
  readonly serverMs: number
}

/**
 * The window of the script moment to draw now, or `null`: the date moments from the machine's local midnight,
 * the host's from the remote's instant, a rehearsal from its own start.
 *
 * Derived on every render from the clock, like `useMidnightMoment`: nothing is counted. One `setTimeout`,
 * replaced at each boundary, makes a render happen when the window opens or closes; a hidden tab throttles
 * timers, so coming back to the foreground renders again. The window is the whole moment: the drawing
 * (`WallMoment`) is a script that plays itself from the offset it mounts at.
 */
export const useScriptMoment = ({
  ambiance,
  now,
  remoteMoment,
  byDate,
  fromHost,
  rehearse,
}: ScriptMomentInput): MomentWindow | null => {
  const [tick, setTick] = useState(0)
  const [rehearsal, setRehearsal] = useState<Rehearsal | null>(null)
  const kind = wallMomentOf(ambiance)
  const script = kind !== null && isScriptMoment(kind) ? kind : null

  useEffect(() => {
    // The rehearsal starts when the wall first can play it, which only an effect can tell.
    if (script !== null && rehearse && rehearsal === null) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setRehearsal({ machineMs: machineNow(), serverMs: now() })
    }
    if ((script === null || !rehearse) && rehearsal !== null) setRehearsal(null)
  }, [script, rehearse, rehearsal, now])

  let current: MomentWindow | null = null
  let wakeInMs = IDLE_RECHECK_MS
  if (script !== null) {
    if (rehearse) {
      if (rehearsal === null) wakeInMs = MAX_TIMEOUT_MS
      else {
        const { lengthMs } = MOMENTS[script]
        const left = lengthMs - Math.max(0, machineNow() - rehearsal.machineMs)
        if (left > 0) {
          current = { kind: script, startMs: rehearsal.serverMs, lengthMs }
          wakeInMs = left
        } else wakeInMs = MAX_TIMEOUT_MS
      }
    } else if (isHostMoment(script)) {
      if (fromHost) {
        const schedule = hostWindowAt(ambiance, remoteMoment, now())
        current = schedule.window
        wakeInMs = schedule.wakeInMs
      }
    } else if (byDate) {
      const schedule = dateWindowAt(now(), script as DateScriptKind)
      current = schedule.window
      wakeInMs = schedule.wakeInMs
    }
  }

  const active = script !== null
  useEffect(() => {
    if (!active) return undefined
    const timer = setTimeout(
      () => setTick((count) => count + 1),
      Math.min(Math.max(1, wakeInMs), MAX_TIMEOUT_MS),
    )
    return () => clearTimeout(timer)
    // `tick` re-arms a timer that fired a hair before the boundary.
  }, [active, wakeInMs, tick, current?.startMs, current?.kind])

  useEffect(() => {
    if (!active) return undefined
    const onVisible = () => {
      if (document.visibilityState === 'visible') setTick((count) => count + 1)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [active])

  return current
}
