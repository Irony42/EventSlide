import { useId } from 'react'
import {
  isAmbianceInSeason,
  splitBySeason,
  useOutOfSeasonOpen,
} from '../../../../design-system/ambianceSeasons'
import { Icon } from '../../../../design-system/components/Icon'
import { THEME_AMBIANCES, isThemeAmbiance } from '../../../../design-system/eventTheme'
import type { EventSettingsDto } from '../../../../lib/api/dto'
import { useTranslations } from '../../../../lib/i18n/useTranslations'
import styles from './controls.module.css'

type Ambiance = EventSettingsDto['theme']['ambiance']

export interface AmbianceSwatchesProps {
  readonly value: Ambiance
  /** The day the seasons are judged on: the event's own date, or today (`seasonReferenceDate`). */
  readonly on: Date
  /** Never called with `custom`: that one is made on its own page. */
  readonly onChange: (ambiance: Exclude<Ambiance, 'custom'>) => void
}

/**
 * The drawn ambiances as swatches: a "Aa" on the ambiance's own ground with its accent. The swatch
 * wears the ambiance through `data-event-ambiance`, the way a template preview does, so its colours
 * are the real tokens and `data-template-preview` keeps the page around it on the event's own look.
 * « Sur mesure » is listed only while it is the current one. The ambiances of the event's own time of
 * year come first under a « De saison » heading, then the year-round ones. The ambiances of another time of year
 * are folded after the others in a « Hors saison » group, open while the event wears one of them.
 */
export function AmbianceSwatches({ value, on, onChange }: AmbianceSwatchesProps) {
  const t = useTranslations()
  const name = useId()
  const seasonalId = `${name}-seasonal`
  const yearRoundId = `${name}-year-round`
  const copy = t.admin.appearance
  const shown = THEME_AMBIANCES.filter((ambiance) => ambiance !== 'custom' || value === 'custom')
  const { seasonal, yearRound, outOfSeason } = splitBySeason(shown, on)
  const fold = useOutOfSeasonOpen(!isAmbianceInSeason(value, on))

  const swatch = (ambiance: Ambiance) => (
    <label key={ambiance} className={styles['tile']}>
      <input
        type="radio"
        className={styles['input']}
        name={name}
        checked={value === ambiance}
        disabled={ambiance === 'custom'}
        onChange={() => {
          if (isThemeAmbiance(ambiance) && ambiance !== 'custom') onChange(ambiance)
        }}
      />
      {ambiance === 'custom' ? (
        <span className={styles['swatch']}>
          <Icon name="palette" />
        </span>
      ) : (
        <span
          className={styles['swatch']}
          aria-hidden="true"
          data-event-ambiance={ambiance}
          data-template-preview="swatch"
        >
          <b>Aa</b>
          <i />
        </span>
      )}
      <span>{t.admin.themeAmbianceNames[ambiance]}</span>
      <Icon name="check" size="sm" className={styles['check']} />
    </label>
  )

  return (
    <fieldset className={styles['field']}>
      <legend className={styles['legend']}>{t.admin.themeAmbiance}</legend>
      {seasonal.length === 0 ? null : (
        <div role="group" aria-labelledby={seasonalId}>
          <p id={seasonalId} className={styles['groupTitle']}>
            {copy.seasonalTitle}
          </p>
          <div className={styles['swatches']}>{seasonal.map(swatch)}</div>
        </div>
      )}
      {seasonal.length === 0 ? (
        <div className={styles['swatches']}>{yearRound.map(swatch)}</div>
      ) : (
        <div role="group" aria-labelledby={yearRoundId}>
          <p id={yearRoundId} className={styles['groupTitle']}>
            {copy.yearRoundTitle}
          </p>
          <div className={styles['swatches']}>{yearRound.map(swatch)}</div>
        </div>
      )}
      {outOfSeason.length === 0 ? null : (
        <details
          className={styles['offSeason']}
          open={fold.open}
          onToggle={(event) => fold.onToggle(event.currentTarget.open)}
        >
          <summary className={styles['offSeasonSummary']}>
            <span>{copy.outOfSeasonSummary(outOfSeason.length)}</span>
            <Icon name="chevron" size="sm" className={styles['offSeasonChevron']} />
          </summary>
          <p className={styles['offSeasonHint']}>{copy.outOfSeasonHint}</p>
          <div className={styles['swatches']}>{outOfSeason.map(swatch)}</div>
        </details>
      )}
    </fieldset>
  )
}
