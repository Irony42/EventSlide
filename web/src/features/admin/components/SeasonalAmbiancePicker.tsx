import { useId } from 'react'
import { Icon } from '../../../design-system/components/Icon'
import { splitBySeason, type PlainAmbiance } from '../../../design-system/ambianceSeasons'
import { THEME_AMBIANCES } from '../../../design-system/eventTheme'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import cards from './AmbianceCards.module.css'
import styles from './SeasonalAmbiancePicker.module.css'

export interface SeasonalAmbiancePickerProps {
  /** The ambiance the host picked here, or `null` for the template's own (or the product's). */
  readonly value: PlainAmbiance | null
  readonly disabled: boolean
  /** The day the seasons are judged on: the date typed in the form, else today (`seasonReferenceDate`). */
  readonly on: Date
  readonly onChange: (ambiance: PlainAmbiance | null) => void
}

const PLAIN: readonly PlainAmbiance[] = THEME_AMBIANCES.filter(
  (ambiance): ambiance is PlainAmbiance => ambiance !== 'custom',
)

/**
 * The ambiances of the event's own time of year, offered under the templates on the create form
 * (Pierre, 11/12: put them in front of the hosts who are creating an event now). Optional: the
 * first choice, « Garder l'ambiance habituelle », is the one that is on.
 *
 * Surface: the host's laptop or phone, while the event is being created.
 *
 * One radio group. A card is the ambiance's own picture, as on the appearance page
 * (`data-event-ambiance` + `data-template-preview`, so it never re-themes the form around it), and
 * the chosen one is shown by an outline **and** a check mark, never by colour alone. A radio cannot
 * be un-picked by clicking it again, so the way back is the first option, which is a real radio too.
 * The row is absent when no ambiance is in season on `on` (March to September, in the table today).
 */
export function SeasonalAmbiancePicker({
  value,
  disabled,
  on,
  onChange,
}: SeasonalAmbiancePickerProps) {
  const t = useTranslations()
  const group = useId()
  const hintId = useId()
  const { seasonal } = splitBySeason(PLAIN, on)
  if (seasonal.length === 0) return null

  const names = t.admin.themeAmbianceNames

  return (
    <fieldset
      className={styles['group']}
      data-testid="seasonal-ambiances"
      aria-describedby={hintId}
    >
      <legend className={styles['legend']}>{t.admin.seasonalAmbianceTitle}</legend>
      <p id={hintId} className={styles['hint']}>
        {t.admin.seasonalAmbianceHint}
      </p>

      <label className={styles['none']}>
        <input
          type="radio"
          className={styles['radio']}
          name={group}
          value=""
          checked={value === null}
          disabled={disabled}
          onChange={() => onChange(null)}
        />
        <span>{t.admin.seasonalAmbianceNone}</span>
      </label>

      <div className={styles['cards']}>
        {seasonal.map((ambiance) => (
          <label key={ambiance} className={cards['card']}>
            <input
              type="radio"
              className={cards['input']}
              name={group}
              value={ambiance}
              checked={value === ambiance}
              disabled={disabled}
              onChange={() => onChange(ambiance)}
            />
            <span
              className={cards['picture']}
              aria-hidden="true"
              data-event-ambiance={ambiance}
              data-template-preview="ambiance-card"
            >
              <span className={cards['display']}>{names[ambiance]}</span>
            </span>
            <span className={cards['tick']} aria-hidden="true">
              <Icon name="check" size="sm" />
            </span>
            <span className={cards['text']}>
              <b className={cards['name']}>{names[ambiance]}</b>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
