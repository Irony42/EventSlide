import { useCallback, useEffect, useRef, useState } from 'react'
import type { WallMissionDto } from '../../../lib/api/dto'

/** A mission carton comes up once every this many automatic slide changes. */
export const MISSION_CARTON_EVERY = 6

/**
 * Where in that cycle it lands: halfway, so a guestbook card on the usual "every sixth" cadence and
 * a mission carton never ask for the same change.
 */
export const MISSION_CARTON_PHASE = 3

/** How long a carton stays up; the slideshow waits under it, as it does under a guestbook card. */
export const MISSION_CARTON_MS = 8_000

export interface MissionCarton {
  readonly mission: WallMissionDto
  /** Its place in the host's whole list, from 1, and the length of that list. */
  readonly position: number
  readonly total: number
}

export interface WallMissionCarton {
  /** The carton on screen now, or `null`. While it is up the slideshow holds still. */
  readonly carton: MissionCarton | null
  /** The host pressed an arrow: the carton goes at once. */
  readonly dismiss: () => void
}

/** A once-for-the-evening prompt somebody already answered has nothing left to ask the room. */
const stillAsks = (mission: WallMissionDto): boolean =>
  !(mission.scope === 'event' && mission.achieved)

/**
 * The mission carton (the missions' place, 03/12): every sixth photograph, one of the host's prompts
 * takes the whole screen for a few seconds, the way a guestbook card does, so the room reads it from
 * the back of the hall and it covers no photograph while it is up.
 *
 * The prompts take turns in the host's order, skipping a once-for-the-evening one that is done. It
 * waits while something else holds the room (`held`: a running challenge, an announcement, a
 * guestbook card, a featured photograph), and a prompt the host deletes takes its carton with it.
 */
export const useMissionCarton = (
  missions: readonly WallMissionDto[],
  generation: number,
  held = false,
): WallMissionCarton => {
  const [shownId, setShownId] = useState<string | null>(null)
  const dismiss = useCallback(() => setShownId(null), [])
  const seen = useRef(generation)
  const lastShown = useRef<string | null>(null)
  const latest = useRef(missions)
  const heldRef = useRef(held)

  useEffect(() => {
    latest.current = missions
    heldRef.current = held
  }, [missions, held])

  useEffect(() => {
    if (generation === seen.current) return
    seen.current = generation
    if (generation % MISSION_CARTON_EVERY !== MISSION_CARTON_PHASE) return
    if (heldRef.current) return

    // The next prompt after the last one shown, in the host's whole list: a position in the list of
    // prompts still asking would shift as once-for-the-evening ones get answered and show one twice.
    const list = latest.current
    const from = list.findIndex((mission) => mission.id === lastShown.current)
    for (let step = 1; step <= list.length; step += 1) {
      const next = list[(from + step) % list.length]
      if (next !== undefined && stillAsks(next)) {
        lastShown.current = next.id
        setShownId(next.id)
        return
      }
    }
  }, [generation])

  useEffect(() => {
    if (shownId === null) return undefined
    const timer = window.setTimeout(() => setShownId(null), MISSION_CARTON_MS)
    return () => window.clearTimeout(timer)
  }, [shownId])

  const index = shownId === null ? -1 : missions.findIndex((mission) => mission.id === shownId)
  const mission = missions[index]
  return {
    carton: mission === undefined ? null : { mission, position: index + 1, total: missions.length },
    dismiss,
  }
}
