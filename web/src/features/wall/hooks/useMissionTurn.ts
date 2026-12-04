import { useEffect, useState } from 'react'

/**
 * How long each mission stays in the invitation before the next one takes its place.
 *
 * Long enough to read a sixty-character prompt from the back of the room twice over; the list cycles
 * slowly enough that a guest who looks up twice in a minute sees two different ideas.
 */
export const MISSION_TURN_MS = 8_000

/**
 * Which of `count` missions is on screen now: one at a time, in the host's order, on a fixed clock.
 *
 * The wall has no room for the whole list over the photographs (up to twelve prompts), so the
 * invitation carries one and turns through them. A list of one never turns, and an empty one
 * answers 0 for a caller that renders nothing anyway.
 */
export function useMissionTurn(count: number, periodMs: number = MISSION_TURN_MS): number {
  const [turn, setTurn] = useState(0)

  useEffect(() => {
    if (count < 2) return undefined
    const timer = window.setInterval(() => setTurn((current) => current + 1), periodMs)
    return () => window.clearInterval(timer)
  }, [count, periodMs])

  return count === 0 ? 0 : turn % count
}
