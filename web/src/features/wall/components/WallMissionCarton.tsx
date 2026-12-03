import { Eyebrow } from '../../../design-system/components/Eyebrow'
import { Ornament } from '../../../design-system/components/Ornament'
import { StatusIcon } from '../../../design-system/components/StatusIcon'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import type { MissionCarton } from '../hooks/useMissionCarton'
import messageStyles from './WallMessage.module.css'
import styles from './WallMissionCarton.module.css'

export interface WallMissionCartonProps {
  readonly carton: MissionCarton
  /** The join code, to say where to send the photograph; absent, the line is left out. */
  readonly code: string | null
}

/**
 * One mission, full frame, between two photographs (the missions' place, 03/12).
 *
 * The guestbook card's frame and carton (`WallMessage`), so the room already knows the shape: which
 * mission of how many, the prompt in the carton's face, then whether it is the room's turn or how
 * many guests have answered it, and the code to send with. Nothing moves on it.
 */
export function WallMissionCarton({ carton, code }: WallMissionCartonProps) {
  const text = useTranslations()
  const { mission } = carton

  return (
    <figure
      className={messageStyles['card']}
      data-testid="wall-mission-carton"
      data-mission-answered={mission.achieved ? 'true' : 'false'}
    >
      <div className={messageStyles['carton']}>
        <Eyebrow size="xl">{text.wall.missionTurn(carton.position, carton.total)}</Eyebrow>
        <p className={styles['prompt']}>{mission.prompt}</p>
        <Ornament />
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
        {code === null ? null : (
          <p className={styles['send']}>{text.wall.missionCartonSend(code)}</p>
        )}
      </div>
    </figure>
  )
}
