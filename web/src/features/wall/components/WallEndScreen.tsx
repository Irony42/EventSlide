import { useLocale, useTranslations } from '../../../lib/i18n/useTranslations'
import { formatDay } from '../../../lib/format'
import { Eyebrow } from '../../../design-system/components/Eyebrow'
import { Ornament } from '../../../design-system/components/Ornament'
import { Seal } from '../../../design-system/components/Seal'
import styles from './WallEndScreen.module.css'

export interface WallEndScreenProps {
  readonly eventName: string
  /** The printed start of the evening, an ISO-8601 instant: the day only, as on the welcome carton. */
  readonly startsAt?: string | null
}

/**
 * What the room reads once the host has closed the event and no photograph is left to show
 * (front audit #5, carton place e): the welcome carton's other half. A heart seal, the "Merci"
 * eyebrow, the event's name in the carton's face, the ornament, the thanks.
 *
 * Nobody can send a photo any more, so there is no QR, no code and no "Bienvenue": an invitation
 * that cannot be answered is worse than none. Light touch (spec 42): the type of the carton on the
 * wall's own ground, no frame.
 */
export function WallEndScreen({ eventName, startsAt = null }: WallEndScreenProps) {
  const text = useTranslations()
  const { locale } = useLocale()
  const day = startsAt === null ? null : formatDay(startsAt, locale)

  return (
    <section className={styles['end']} data-testid="wall-empty">
      <div className={styles['carton']} data-testid="wall-empty-copy">
        <Seal name={text.carton.sealClosed} icon="heart" />
        <Eyebrow size="xl">{text.carton.eyebrowThanks}</Eyebrow>
        <h1 className={styles['name']}>{eventName}</h1>
        <Ornament />
        {day === null ? null : (
          <p className={styles['date']} data-testid="wall-empty-date">
            {day}
          </p>
        )}
        <p className={styles['thanks']} data-testid="wall-empty-title">
          {text.wall.emptyClosed}
        </p>
      </div>
    </section>
  )
}
