import { useEffect, useState } from 'react'
import { serverNowFrom } from './serverClock'

/** How often a countdown in days is worked out again: a day count moves slowly, a minute is plenty. */
export const SERVER_NOW_TICK_MS = 60_000

/** This machine's clock. A named read, as `useServerCountdown` keeps its own. */
const localNow = (): number => Date.now()

/**
 * The server's clock, now, read again on every render, and rendered again once a minute: this
 * machine's clock plus the offset measured at the last read (`serverOffsetMs`), so a phone set to the
 * wrong day does not misstate the day an album is deleted.
 *
 * The local reading is taken **again on every render**, not kept from the last tick. It was kept
 * until the offset changed, and "the offset changed" is a comparison of two numbers: on one machine
 * they are a few milliseconds each, so the read that follows "Terminer la soirée" often measures
 * the very number the page already held, no new reading was taken, and the clock stayed as old as
 * the page (or the last tick). The deletion date the server had just stamped, exactly the retention
 * on from that instant, then lay in the future of that clock, outside the band's window, and the
 * band was missing for up to a minute (export-purge on WebKit, 18/12). A reading at render time is
 * never behind a measurement taken before it. The interval only makes the page render again.
 *
 * The interval exists for as long as the component and is cleared with it: a host leaving the page
 * open all evening accumulates nothing.
 */
export const useServerNow = (offsetMs: number): number => {
  const [, setTicks] = useState(0)

  useEffect(() => {
    const timer = setInterval(() => setTicks((ticks) => ticks + 1), SERVER_NOW_TICK_MS)
    return () => clearInterval(timer)
  }, [])

  return serverNowFrom(localNow(), offsetMs)
}
