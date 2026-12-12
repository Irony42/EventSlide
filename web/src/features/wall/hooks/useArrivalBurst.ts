import { useCallback, useRef, useState } from 'react'
import type { WallResponse } from '../../../lib/api/dto'
import {
  detectArrivals,
  NO_ARRIVALS,
  RESUME_GAP_MS,
  type Arrivals,
  type WallSnapshot,
} from '../arrivals'
import { awaitsReveal } from '../revealGate'

export interface ArrivalBurst {
  /** How many reads brought new photographs so far: the `pulse` of the front effects layer. */
  readonly pulse: number
  /** Fed with every successful read of the wall, changed or not. Stable. */
  readonly observe: (response: WallResponse) => void
  /** The challenge banner is up: arrivals wait (they are not dropped) and play together after. Stable. */
  readonly hold: (held: boolean) => void
  /** The id of the newest photograph seen arriving, or null: what the burst may aim at. Stable. */
  readonly newestId: () => string | null
}

/**
 * What came between two reads. With the server's total on both sides it is `detectArrivals`; without
 * one (the usual case) the new ids alone say it. A total made of the window's own size would read 0
 * once the window is full (200 photographs: a new one pushes the oldest out), and the burst would be
 * lost for the rest of the night. A burst is a decoration: a deletion with an arrival in the same
 * read may play one, which a counter or a sound would not accept.
 */
const arrivalsBetween = (before: WallSnapshot | null, after: WallSnapshot): Arrivals => {
  if (before !== null && before.total !== null && after.total !== null) {
    return detectArrivals(before, after)
  }
  if (before === null || after.at - before.at > RESUME_GAP_MS) return NO_ARRIVALS
  const known = new Set(before.items.map((item) => item.id))
  const fresh = after.items.filter((item) => !known.has(item.id))
  return {
    photos: fresh.filter((item) => item.kind === 'photo').length,
    clips: fresh.filter((item) => item.kind === 'clip').length,
  }
}

/**
 * The festive arrival burst's input (the effect itself is `FxLayer kind="burst"`).
 *
 * It runs its own `detectArrivals`, like `useWallSound`, because the burst must not depend on the
 * host's "new photo signal" switch; it honours the reveal gate (`silencedBeforeReveal`) and the
 * challenge hold. Several photographs in one read, or several reads during a hold, are one pulse:
 * the layer throttles on top of that.
 */
export const useArrivalBurst = (): ArrivalBurst => {
  const [pulse, setPulse] = useState(0)
  const snapshot = useRef<WallSnapshot | null>(null)
  const held = useRef(false)
  const waiting = useRef(false)
  const newest = useRef<string | null>(null)

  const observe = useCallback((response: WallResponse) => {
    // Before the reveal nothing is a souvenir yet: stay silent and start again from the reveal.
    if (awaitsReveal(response.reveal)) {
      snapshot.current = null
      return
    }
    const taken: WallSnapshot = {
      items: response.items.map((item) => ({ id: item.id, kind: item.kind })),
      // The server sends a total only when a host switch needs one (counter, signal, sound).
      total: response.souvenirCount ?? null,
      at: Date.now(),
    }
    const previous = snapshot.current
    const arrivals = arrivalsBetween(previous, taken)
    snapshot.current = taken
    if (arrivals.photos + arrivals.clips === 0) return
    const known = new Set((previous?.items ?? []).map((item) => item.id))
    newest.current = taken.items.find((item) => !known.has(item.id))?.id ?? null
    if (held.current) waiting.current = true
    else setPulse((count) => count + 1)
  }, [])

  const hold = useCallback((value: boolean) => {
    held.current = value
    if (!value && waiting.current) {
      waiting.current = false
      setPulse((count) => count + 1)
    }
  }, [])

  const newestId = useCallback(() => newest.current, [])

  return { pulse, observe, hold, newestId }
}
