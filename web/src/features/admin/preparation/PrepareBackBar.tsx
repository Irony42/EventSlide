import { Link } from 'react-router-dom'
import { Button } from '../../../design-system/components/Button'
import { Notice } from '../../../design-system/components/Notice'
import { VisuallyHidden } from '../../../design-system/components/VisuallyHidden'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { EventActionIcon } from '../components/EventActionIcon'
import type { PreparationController } from '../hooks/usePreparation'
import { eventBase, type EventSection } from '../eventLayout/eventSections'
import { PreparationBar } from './PreparationBar'
import { LINE_GLYPH, LINE_PATH, cellsOf, pageBar } from './preparationView'
import styles from './PrepareBackBar.module.css'

/**
 * The bar at the head of every page of the list (spec 41, B3; surface: the owner of a draft): the way back to
 * « Préparer », where this line stands in words, the line that comes next, and the host's agreement on this page
 * when it has one. It says what the server says: the tick comes from the fact, never from this bar.
 *
 * Above the cards' preview it is one line on a phone (spec 54, 5.15): the way back, the count and the next line,
 * the sentence left to a screen reader.
 */
export function PrepareBackBar({
  slug,
  section,
  controller,
}: {
  readonly slug: string
  readonly section: EventSection
  readonly controller: PreparationController
}) {
  const t = useTranslations()
  const { data } = controller
  if (data === null) return null
  const bar = pageBar(data, section)
  if (bar === null) return null

  const base = eventBase(slug)
  const count = t.preparation.count(data.doneCount, data.requiredCount)
  const label = t.preparation.lines[bar.current.key]
  const compact = section === 'print'
  const words = {
    appearance: t.preparation.keepAppearance,
    moderation: t.preparation.keepModeration,
    invitations: t.preparation.noInvitation,
  } as const

  return (
    <>
      <nav
        className={styles['bar']}
        aria-label={t.preparation.barLabel}
        data-testid="prepare-bar"
        data-compact={compact || undefined}
      >
        <Link className={styles['back']} to={`${base}/before`}>
          <span aria-hidden="true">←</span>
          {t.eventMenu.moments.before}
        </Link>
        {compact ? (
          <span className={styles['short']} aria-hidden="true">
            {count}
          </span>
        ) : null}
        <PreparationBar cells={cellsOf(data)} className={styles['cells']} />
        <span className={styles['here']}>
          {bar.done ? t.preparation.barDone(count, label) : t.preparation.barTodo(count, label)}
        </span>
        {bar.agreements.map((key) => (
          <Button
            key={key}
            size="sm"
            variant="ghost"
            loading={controller.isPending(key)}
            onClick={() => void controller.acknowledge(key)}
          >
            {words[key]}
            <VisuallyHidden> {t.preparation.lines[key]}</VisuallyHidden>
          </Button>
        ))}
        {bar.next === null ? null : (
          <span className={styles['next']}>
            <span className={styles['nextWord']}>{t.preparation.barNext}</span>
            <Link to={`${base}/${LINE_PATH[bar.next.key]}`}>
              <EventActionIcon glyph={LINE_GLYPH[bar.next.key]} />
              {t.preparation.lines[bar.next.key]}
              <span aria-hidden="true"> →</span>
            </Link>
          </span>
        )}
      </nav>
      {controller.error === null ? null : (
        <Notice tone="danger" role="alert" variant="boxed">
          {controller.error}
        </Notice>
      )}
    </>
  )
}
