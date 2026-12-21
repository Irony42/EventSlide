import { useEffect, useState } from 'react'

/**
 * The value, taken again `delay` ms after it last changed: what a thumbnail is redrawn from, so a
 * host typing does not redraw it on every key (spec 52 §3, « 300 ms après la dernière frappe »).
 */
export const useSettled = <T>(value: T, delay: number): T => {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), delay)
    return () => window.clearTimeout(timer)
  }, [value, delay])
  return settled
}
