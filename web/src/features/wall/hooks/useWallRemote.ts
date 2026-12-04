import { useEffect, useState } from 'react'
import type { WallRemoteDto } from '../../../lib/api/dto'
import { wallRemoteAt, type WallRemoteView } from '../wallRemote'

/** The longest a `setTimeout` can be asked to wait (a signed 32-bit number of milliseconds). */
const MAX_TIMEOUT_MS = 2_147_483_647

/**
 * The wall remote control, as this screen obeys it (spec 40, §6): derived from the server's clock
 * on every render, so a projector whose own clock is minutes off still ends a featuring and brings
 * the card back at the server's second.
 *
 * One `setTimeout`, replaced at each deadline and cleared on unmount, wakes the page when the next
 * deadline passes (the mechanism of `useWallAnnouncements`). There is none for the pause, which
 * never expires. A hidden tab throttles timers, so coming back to the foreground renders again.
 */
export const useWallRemote = (
  remote: WallRemoteDto | undefined,
  now: () => number,
): WallRemoteView => {
  const [tick, setTick] = useState(0)
  const view = wallRemoteAt(remote, now())
  const next = view.nextChangeMs

  useEffect(() => {
    if (next === null) return undefined
    const delay = Math.min(Math.max(0, next - now()), MAX_TIMEOUT_MS)
    const timer = window.setTimeout(() => setTick((count) => count + 1), delay)
    return () => window.clearTimeout(timer)
    // `tick` re-arms a timer that fired a hair before the deadline: the derived `next` is then unchanged.
  }, [next, now, tick])

  const watching = next !== null
  useEffect(() => {
    if (!watching) return undefined
    const onVisible = () => {
      if (document.visibilityState === 'visible') setTick((count) => count + 1)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [watching])

  return view
}
