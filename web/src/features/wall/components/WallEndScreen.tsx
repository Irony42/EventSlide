import { useLocale, useTranslations } from '../../../lib/i18n/useTranslations'
import { formatDay } from '../../../lib/format'
import { eveningZone } from '../../../lib/invite/timeZones'
import { Eyebrow } from '../../../design-system/components/Eyebrow'
import { Ornament } from '../../../design-system/components/Ornament'
import { Medallion } from '../../../design-system/components/Medallion'
import { WallRevealWait, type WallRevealWaitProps } from './WallRevealWait'
import { cx } from '../../../design-system/classNames'
import styles from './WallEndScreen.module.css'
import shine from './GoldShine.module.css'

export interface WallEndScreenProps {
  readonly eventName: string
  /** The printed start of the evening, an ISO-8601 instant: the day only, as on the welcome carton. */
  readonly startsAt?: string | null
  /** The evening's own zone (spec 54): the day is read there, never where the screen is. */
  readonly timeZone?: string | null
  /** A reveal still pending on a closed evening (spec 23): its hour and count stay under the thanks. */
  readonly reveal?: WallRevealWaitProps | null
}

/**
 * What the room reads once the host has closed the event and no photograph is left to show
 * (front audit #5, carton place e): the welcome carton's other half. A heart medallion (one outline, in the accent), the "Merci"
 * eyebrow, the event's name in the carton's face, the ornament, the thanks.
 *
 * Nobody can send a photo any more, so there is no QR, no code and no "Bienvenue": an invitation
 * that cannot be answered is worse than none. It keeps the welcome carton's frame, so its ink is held at
 * 7:1 on the base surface even over a photographed ground.
 */
export function WallEndScreen({
  eventName,
  startsAt = null,
  timeZone = null,
  reveal = null,
}: WallEndScreenProps) {
  const text = useTranslations()
  const { locale } = useLocale()
  const day = startsAt === null ? null : formatDay(startsAt, locale, eveningZone(timeZone))

  return (
    <section className={styles['end']} data-testid="wall-empty">
      <div className={styles['carton']} data-testid="wall-empty-copy">
        <Medallion icon="heart" label={text.carton.sealClosed} />
        <Eyebrow size="xl">{text.carton.eyebrowThanks}</Eyebrow>
        <h1 className={cx(styles['name'], shine['shine'])}>{eventName}</h1>
        <Ornament />
        {day === null ? null : (
          <p className={styles['date']} data-testid="wall-empty-date">
            {day}
          </p>
        )}
        <p className={styles['thanks']} data-testid="wall-empty-title">
          {text.wall.emptyClosed}
        </p>
        {reveal === null ? null : <WallRevealWait {...reveal} />}
      </div>
    </section>
  )
}
