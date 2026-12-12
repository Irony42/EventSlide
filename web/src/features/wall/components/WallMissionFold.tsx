import { useEffect, useState, type Ref } from 'react'
import { Card } from '../../../design-system/components/Card'
import type { WallMissionDto } from '../../../lib/api/dto'
import type { MissionPlace } from '../missionPlace'
import { WallMissionTurn } from './WallMissionTurn'
import { WallMissions } from './WallMissions'
import styles from './WallMissionFold.module.css'

export interface WallMissionFoldProps {
  readonly missions: readonly WallMissionDto[]
  /** Decided per photograph by `missionPlace`: the whole list beside it, or one prompt in the corner. */
  readonly place: MissionPlace
  /** The invisible ruler `useMissionPlace` reads the column's reach from. */
  readonly probeRef: Ref<HTMLSpanElement>
}

/**
 * The spotlight's prompts, unfolded beside a narrow photograph and folded over a wide one (08/12).
 *
 * Both shapes are always mounted, stacked in one grid cell, and the place only says which one shows:
 * that is what lets the change be a movement rather than a cut. When the photograph turns wide the list
 * folds up into the corner and the one-prompt card opens out of it; when it turns narrow again the card
 * closes and the rows come back one after the other. Opacity and transform only (DESIGN-SYSTEM.md §7),
 * timed with the photograph's own crossfade, and a cut under `prefers-reduced-motion` (`base.css`).
 *
 * This is the one movement on the mission surfaces, and it is rare by construction: it plays when the
 * shape of the photograph on screen changes, not when a guest answers a prompt (`WallMissions` argues
 * why that stands still).
 *
 * The list stays the accessible statement of the prompts in both places, the way the wall says them to
 * anything that reads the page; the folded card is a picture of one of its rows and is hidden from the
 * accessibility tree, so no prompt is announced twice.
 */
export function WallMissionFold({ missions, place, probeRef }: WallMissionFoldProps) {
  // No movement on the first frame: the wall opens on its place, it does not travel to it.
  const [moves, setMoves] = useState(false)
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setMoves(true))
    return () => window.cancelAnimationFrame(frame)
  }, [])

  return (
    <div
      className={styles['fold']}
      data-testid="wall-mission-fold"
      data-wall-keep-clear=""
      data-mission-place={place}
      data-motion={moves ? 'on' : undefined}
    >
      <span ref={probeRef} className={styles['probe']} aria-hidden="true" />
      <div className={styles['full']}>
        <WallMissions missions={missions} stacked />
      </div>
      <Card className={styles['folded']} aria-hidden="true" data-testid="wall-mission-folded">
        <WallMissionTurn missions={missions} />
      </Card>
    </div>
  )
}
