import { useEffect, useRef, useState } from 'react'
import type { UploadItemState } from './useUploadQueue'

/**
 * How many photographs have reached the server in this visit: the festive burst's input.
 *
 * Counts ids, not rows: a row leaves the list when the guest clears it, and a count read off the
 * list would then go down and up again. Only the rows that settle as `done` count (not a duplicate,
 * not one the outbox holds for later): the burst is the reward for a photograph that arrived.
 */
export function useSentPulse(items: readonly { id: string; state: UploadItemState }[]): number {
  const counted = useRef(new Set<string>())
  const [pulse, setPulse] = useState(0)
  useEffect(() => {
    const fresh = items.filter((item) => item.state === 'done' && !counted.current.has(item.id))
    if (fresh.length === 0) return
    for (const item of fresh) counted.current.add(item.id)
    setPulse((was) => was + fresh.length)
  }, [items])
  return pulse
}
