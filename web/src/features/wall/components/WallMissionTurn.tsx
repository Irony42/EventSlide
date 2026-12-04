import { StatusIcon } from '../../../design-system/components/StatusIcon'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import type { WallMissionDto } from '../../../lib/api/dto'
import { useMissionTurn } from '../hooks/useMissionTurn'
import styles from './WallMissionTurn.module.css'

export interface WallMissionTurnProps {
  readonly missions: readonly WallMissionDto[]
}

/**
 * The mission of the moment, at the top of the invitation (the missions' place, 03/12).
 *
 * The corner panel that listed every prompt sat over the photographs in every layout. Here the
 * prompts take turns inside the invitation instead — what to photograph and where to send it, in
 * one place the layout already makes room for — so a mission covers no photograph at all.
 *
 * The same two shapes as the list: a once-for-the-evening prompt done reads "Fait", a per-guest one
 * the number of guests, and one nobody has answered says it is the room's turn. Colour is never the
 * only signal: a done prompt carries the check glyph and the word.
 *
 * The swap is a cut, not a fade: nothing on the mission surfaces animates (`WallMissions` gives
 * the argument), so there is no `prefers-reduced-motion` answer to give here either.
 */
export function WallMissionTurn({ missions }: WallMissionTurnProps) {
  const text = useTranslations()
  const index = useMissionTurn(missions.length)
  const mission = missions[index]

  if (mission === undefined) return null

  return (
    <div
      className={styles['turn']}
      data-testid="wall-mission-turn"
      // Read by the end-to-end journey, which measures state rather than pixels.
      data-mission-answered={mission.achieved ? 'true' : 'false'}
    >
      <p className={styles['eyebrow']}>{text.wall.missionTurn(index + 1, missions.length)}</p>
      <p className={styles['prompt']}>{mission.prompt}</p>
      <p className={styles['state']}>
        {mission.achieved ? (
          <>
            <StatusIcon tone="success" className={styles['icon']} />
            {mission.scope === 'guest'
              ? text.wall.missionGuests(mission.completedByGuests)
              : text.wall.missionDone}
          </>
        ) : (
          text.wall.missionYours
        )}
      </p>
    </div>
  )
}
