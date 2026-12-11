import { useId } from 'react'
import { Link } from 'react-router-dom'
import { cx } from '../../../design-system/classNames'
import { Icon } from '../../../design-system/components/Icon'
import {
  isAmbianceInSeason,
  splitBySeason,
  useOutOfSeasonOpen,
  type PlainAmbiance,
} from '../../../design-system/ambianceSeasons'
import { THEME_AMBIANCES } from '../../../design-system/eventTheme'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import styles from './AmbianceCards.module.css'
import type { ThemeAmbiance } from '../../../lib/api/dto'

export interface AmbianceCardsProps {
  /** The ambiance the event wears now. */
  readonly value: ThemeAmbiance
  readonly disabled: boolean
  /** Where the editor of the host's own ambiance is; the link is withheld while the page is read-only. */
  readonly customAmbiancePath: string
  /**
   * The day the seasons are judged on: the event's own date, or today. Passed in, so nothing here
   * reads the clock (`seasonReferenceDate` makes it).
   */
  readonly on: Date
  /** Never called with `custom`: its object is made on its own page (ADR 0011). */
  readonly onChange: (ambiance: PlainAmbiance) => void
}

const PLAIN: readonly PlainAmbiance[] = THEME_AMBIANCES.filter(
  (ambiance): ambiance is PlainAmbiance => ambiance !== 'custom',
)

/**
 * The ambiances as a grid of pictures (Pierre, 25/11, mock-up B1 « Atelier »): each card is the
 * ambiance's own ground, drawn through the real tokens with its name in its own display face, and
 * under it a name, one sentence and who it is for. A choice is a real radio, so the arrow keys move
 * it, and it is shown by an outline **and** a check mark, never by colour alone.
 *
 * Surface: the host's laptop or phone, before the event.
 *
 * The picture wears the ambiance through `data-event-ambiance`, as a template preview does, and
 * `data-template-preview` keeps the console around it on the event's own look: a card never
 * re-themes the page it is a choice on. Its colours, ground and face are those tokens and nothing
 * is written here. « Sur mesure » is the last card and a link: choosing it needs its object, which
 * only its page makes (the server refuses `custom` without one), so it can be neither a radio nor a
 * silent `PATCH`.
 *
 * The ambiances of the event's own time of year (Noël in December) come first under a « De saison »
 * heading, then the year-round ones, then « Sur mesure ». An ambiance of a time of year that is not the
 * event's (Halloween in December) is folded into a « Hors saison » group after the others, so the grid
 * shows what suits the date. The group is in
 * the same fieldset, so it stays one radio group, and it starts open when the event already wears
 * one of its ambiances: the current choice is never hidden.
 */
export function AmbianceCards({
  value,
  disabled,
  customAmbiancePath,
  on,
  onChange,
}: AmbianceCardsProps) {
  const t = useTranslations()
  const group = useId()
  const seasonalId = `${group}-seasonal`
  const yearRoundId = `${group}-year-round`
  const names = t.admin.themeAmbianceNames
  const copy = t.admin.appearance
  const isCustom = value === 'custom'
  const { seasonal, yearRound, outOfSeason } = splitBySeason(PLAIN, on)
  const fold = useOutOfSeasonOpen(!isAmbianceInSeason(value, on))

  const card = (ambiance: PlainAmbiance) => {
    const nameId = `${group}-${ambiance}-name`
    const textId = `${group}-${ambiance}-text`
    return (
      <label key={ambiance} className={styles['card']}>
        <input
          type="radio"
          className={styles['input']}
          name={group}
          value={ambiance}
          checked={value === ambiance}
          disabled={disabled}
          aria-labelledby={nameId}
          aria-describedby={textId}
          onChange={() => onChange(ambiance)}
        />
        <span
          className={styles['picture']}
          aria-hidden="true"
          data-event-ambiance={ambiance}
          data-template-preview="ambiance-card"
        >
          <span className={styles['display']}>{names[ambiance]}</span>
        </span>
        <span className={styles['tick']} aria-hidden="true">
          <Icon name="check" size="sm" />
        </span>
        <span className={styles['text']}>
          <b id={nameId} className={styles['name']}>
            {names[ambiance]}
          </b>
          <span id={textId}>
            {copy.sentences[ambiance]}{' '}
            <span className={styles['for']}>{copy.audience(copy.audiences[ambiance])}</span>
          </span>
        </span>
      </label>
    )
  }

  return (
    <fieldset className={styles['cards']}>
      <legend className="visually-hidden">{copy.ambianceTitle}</legend>
      {/* The ambiances of the time of year first, so a host in December meets Noël before the rest;
          the year-round ones follow under their own heading, which exists only to tell them apart. */}
      {seasonal.length === 0 ? (
        yearRound.map(card)
      ) : (
        <>
          <div role="group" aria-labelledby={seasonalId} className={styles['run']}>
            <p id={seasonalId} className={styles['groupTitle']}>
              {copy.seasonalTitle}
            </p>
            {seasonal.map(card)}
          </div>
          <div role="group" aria-labelledby={yearRoundId} className={styles['run']}>
            <p id={yearRoundId} className={styles['groupTitle']}>
              {copy.yearRoundTitle}
            </p>
            {yearRound.map(card)}
          </div>
        </>
      )}

      {/* Not an option of the group: it leads to the page that makes the host's own ambiance. */}
      {disabled ? (
        <span className={cx(styles['card'], styles['custom'], styles['inert'])}>
          <CustomPicture current={isCustom} />
          <span className={styles['text']}>
            <b className={styles['name']}>
              {names['custom']}
              {/* The tick says it to the eye; this says it to a screen reader, on a page read-only. */}
              {isCustom ? <span className="visually-hidden"> {copy.currentAmbiance}</span> : null}
            </b>
            <span>{copy.sentences['custom']}</span>
          </span>
        </span>
      ) : (
        <Link
          to={customAmbiancePath}
          className={cx(styles['card'], styles['custom'], isCustom && styles['current'])}
          aria-current={isCustom ? 'true' : undefined}
        >
          <CustomPicture current={isCustom} />
          <span className={styles['text']}>
            <b className={styles['name']}>{names['custom']}</b>
            <span>
              {copy.sentences['custom']}{' '}
              <span className={styles['for']}>
                {isCustom ? t.admin.customAmbianceEdit : copy.customCardAction}
              </span>
            </span>
          </span>
        </Link>
      )}

      {outOfSeason.length === 0 ? null : (
        <details
          className={styles['offSeason']}
          open={fold.open}
          onToggle={(event) => fold.onToggle(event.currentTarget.open)}
        >
          <summary className={styles['offSeasonSummary']}>
            <span>{copy.outOfSeasonSummary(outOfSeason.length)}</span>
            <Icon name="chevron" size="sm" className={styles['chevron']} />
          </summary>
          <p className={styles['offSeasonHint']}>{copy.outOfSeasonHint}</p>
          <div className={styles['offSeasonCards']}>{outOfSeason.map(card)}</div>
        </details>
      )}
    </fieldset>
  )
}

function CustomPicture({ current }: { readonly current: boolean }) {
  return (
    <>
      <span className={cx(styles['picture'], styles['stripes'])} aria-hidden="true">
        <Icon name="palette" />
      </span>
      {current ? (
        <span className={styles['tick']} aria-hidden="true">
          <Icon name="check" size="sm" />
        </span>
      ) : null}
    </>
  )
}
