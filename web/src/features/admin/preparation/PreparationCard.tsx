import { Fragment } from 'react'
import { Link } from 'react-router-dom'
import { VisuallyHidden } from '../../../design-system/components/VisuallyHidden'
import { Notice } from '../../../design-system/components/Notice'
import type { PreparationDto, PreparationItemDto } from '../../../lib/api/dto'
import { formatDayMonth } from '../../../lib/format'
import { useLocale, useTranslations } from '../../../lib/i18n/useTranslations'
import { EventActionIcon } from '../components/EventActionIcon'
import type { PreparationController } from '../hooks/usePreparation'
import { PreparationBar } from './PreparationBar'
import {
  LINE_GLYPH,
  LINE_PATH,
  adviceDateOf,
  cardMode,
  cellsOf,
  isPartial,
  lateLines,
  nextItem,
  otherLines,
} from './preparationView'
import styles from './PreparationCard.module.css'

export interface PreparationCardProps {
  readonly slug: string
  readonly controller: PreparationController
  /** The event has no logo yet and the reader can send one: the appearance line says so, with the way there. */
  readonly asksForLogo?: boolean
}

/**
 * The short card of a draft (spec 41, surface: the owner, on a laptop and on a phone): a bar, the next step with
 * the button that goes there, and what else is left in a line each. The whole list is one click away.
 *
 * It replaces the six-line checklist of spec 38, which moved to its own page. Every fact is the server's: a
 * line is done because it saw the fact, the next step is the one it names, and the card is folded to a sentence
 * once everything is done or the start time has passed. It never disappears and never opens anything by itself.
 */
export function PreparationCard({ slug, controller, asksForLogo = false }: PreparationCardProps) {
  const t = useTranslations()
  const { data } = controller
  // The card that holds this decides what to draw before the first answer (a placeholder) and after a failed
  // read (the old links): nothing here.
  if (data === null) return null

  const base = `/admin/events/${slug}`
  const mode = cardMode(data)
  const next = nextItem(data)
  const rows = mode === 'going' ? otherLines(data) : lateLines(data)
  // Counted as done above without the host having touched them (spec 54, 5.14).
  const byModel = data.items.filter((item) => item.byTemplate === true)

  return (
    <div className={styles['wrap']} data-tour="preparation" data-mode={mode}>
      {mode === 'ready' ? (
        <p className={styles['ready']}>
          <span className={styles['readyBox']} aria-hidden="true">
            ✓
          </span>
          <span>{t.preparation.count(data.doneCount, data.requiredCount)}</span>
          <Link to={`${base}/before`}>{t.preparation.review}</Link>
        </p>
      ) : (
        <>
          <div className={styles['progress']}>
            <PreparationBar cells={cellsOf(data)} />
            <span className={styles['count']}>
              {t.preparation.count(data.doneCount, data.requiredCount)}
            </span>
          </div>

          {byModel.length === 0 ? null : (
            <p className={styles['byModel']}>
              {t.preparation.byTemplateLead}{' '}
              {byModel.map((item, index) => (
                <Fragment key={item.key}>
                  {index === 0 ? null : ', '}
                  <Link className={styles['byModelLink']} to={`${base}/${LINE_PATH[item.key]}`}>
                    {t.preparation.lines[item.key]}
                  </Link>
                </Fragment>
              ))}
            </p>
          )}

          {mode === 'going' && next !== null ? (
            <NextStep item={next} base={base} asksForLogo={asksForLogo} />
          ) : null}

          {rows.length === 0 ? null : (
            <ul className={styles['rows']} aria-label={t.preparation.otherSteps}>
              {rows.map((item) => (
                <Row key={item.key} data={data} item={item} base={base} asksForLogo={asksForLogo} />
              ))}
            </ul>
          )}

          <p className={styles['all']}>
            <Link to={`${base}/before`}>{t.preparation.seeAll}</Link>
          </p>
        </>
      )}

      {controller.error === null ? null : (
        <Notice tone="danger" role="alert" variant="boxed">
          {controller.error}
        </Notice>
      )}
    </div>
  )
}

/** The next step: its icon, what it is and why, and the way there (the host's agreements live on the line's own page). */
function NextStep({
  item,
  base,
  asksForLogo,
}: {
  readonly item: PreparationItemDto
  readonly base: string
  readonly asksForLogo: boolean
}) {
  const t = useTranslations()
  const key = item.key

  return (
    <div className={styles['next']}>
      <span className={styles['nextIcon']}>
        <EventActionIcon glyph={LINE_GLYPH[key]} />
      </span>
      <div className={styles['nextBody']}>
        <p className={styles['eyebrow']}>{t.preparation.next}</p>
        <p className={styles['nextTitle']}>{t.preparation.lines[key]}</p>
        <p className={styles['why']}>
          {isPartial(item) ? t.preparation.partial : t.preparation.why[key]}
          {key === 'appearance' && asksForLogo ? (
            <>
              {' '}
              <Link to={`${base}/appearance`}>{t.admin.nowDraftLogo}</Link>
            </>
          ) : null}
        </p>
      </div>
      <div className={styles['nextActions']}>
        <Link className={styles['continue']} to={`${base}/${LINE_PATH[key]}`}>
          {t.preparation.continue}
          <VisuallyHidden> {t.preparation.lines[key]}</VisuallyHidden>
        </Link>
      </div>
    </div>
  )
}

/** A line left to do, in one line: its label as the link, what is half done or when it is advised from. */
function Row({
  data,
  item,
  base,
  asksForLogo,
}: {
  readonly data: PreparationDto
  readonly item: PreparationItemDto
  readonly base: string
  readonly asksForLogo: boolean
}) {
  const t = useTranslations()
  const { locale } = useLocale()
  const from = adviceDateOf(data, item)
  const advised = from === null ? null : formatDayMonth(from, locale)
  const hint = isPartial(item)
    ? t.preparation.partial
    : advised === null
      ? null
      : t.preparation.from(advised)

  return (
    <li className={styles['row']} data-key={item.key} data-state={item.state}>
      <span className={styles['box']} aria-hidden="true" />
      <Link className={styles['rowLabel']} to={`${base}/${LINE_PATH[item.key]}`}>
        {t.preparation.lines[item.key]}
      </Link>
      {item.optional ? <span className={styles['optional']}>{t.preparation.optional}</span> : null}
      {hint === null ? null : <span className={styles['hint']}>{hint}</span>}
      {item.key === 'appearance' && asksForLogo ? (
        <Link className={styles['hint']} to={`${base}/appearance`}>
          {t.admin.nowDraftLogo}
        </Link>
      ) : null}
    </li>
  )
}
