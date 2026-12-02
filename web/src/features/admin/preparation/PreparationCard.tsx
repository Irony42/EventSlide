import { Link } from 'react-router-dom'
import { Button } from '../../../design-system/components/Button'
import { Notice } from '../../../design-system/components/Notice'
import type { PreparationDto, PreparationItemDto } from '../../../lib/api/dto'
import { formatDayMonth } from '../../../lib/format'
import { useLocale, useTranslations } from '../../../lib/i18n/useTranslations'
import type { UiText } from '../../../lib/i18n/translations'
import { EventActionIcon } from '../components/EventActionIcon'
import type { PreparationController } from '../hooks/usePreparation'
import { PreparationBar } from './PreparationBar'
import {
  LINE_GLYPH,
  LINE_PATH,
  adviceDateOf,
  cardMode,
  cellsOf,
  isAgreement,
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

/** What the "Maintenant" card says above the preparation: its small title and its title, by where the host stands. */
export const preparationHeading = (
  data: PreparationDto,
  text: UiText,
): { readonly eyebrow: string; readonly title: string } => {
  const mode = cardMode(data)
  if (mode === 'ready') {
    return { eyebrow: text.admin.nowDraftEyebrow, title: text.preparation.allReady }
  }
  if (mode === 'late') {
    return {
      eyebrow: text.preparation.eyebrowLate,
      title: text.preparation.remaining(data.requiredCount - data.doneCount),
    }
  }
  return { eyebrow: text.admin.nowDraftEyebrow, title: text.preparation.title }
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

          {mode === 'going' && next !== null ? (
            <NextStep item={next} base={base} controller={controller} asksForLogo={asksForLogo} />
          ) : null}

          <ul className={styles['rows']}>
            {(mode === 'going' ? otherLines(data) : lateLines(data)).map((item) => (
              <Row key={item.key} data={data} item={item} base={base} asksForLogo={asksForLogo} />
            ))}
          </ul>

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

/** The next step: its icon, what it is and why, the word the host may give instead, and the way there. */
function NextStep({
  item,
  base,
  controller,
  asksForLogo,
}: {
  readonly item: PreparationItemDto
  readonly base: string
  readonly controller: PreparationController
  readonly asksForLogo: boolean
}) {
  const t = useTranslations()
  const key = item.key
  const words = {
    appearance: t.preparation.keepAppearance,
    moderation: t.preparation.keepModeration,
    invitations: t.preparation.noInvitation,
  } as const

  return (
    <div className={styles['next']}>
      <span className={styles['nextIcon']}>
        <EventActionIcon glyph={LINE_GLYPH[key]} />
      </span>
      <div className={styles['nextBody']}>
        <p className={styles['eyebrow']}>{t.preparation.next}</p>
        <p className={styles['nextTitle']}>{t.preparation.lines[key]}</p>
        <p className={styles['why']}>
          {t.preparation.why[key]}
          {key === 'appearance' && asksForLogo ? (
            <>
              {' '}
              <Link to={`${base}/appearance`}>{t.admin.nowDraftLogo}</Link>
            </>
          ) : null}
        </p>
      </div>
      <div className={styles['nextActions']}>
        {isAgreement(key) ? (
          <Button
            size="sm"
            variant="ghost"
            loading={controller.isPending(key)}
            onClick={() => void controller.acknowledge(key)}
          >
            {words[key]}
          </Button>
        ) : null}
        <Link className={styles['continue']} to={`${base}/${LINE_PATH[key]}`}>
          {t.preparation.continue}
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
