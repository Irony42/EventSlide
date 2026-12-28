import { Button } from '../../../design-system/components/Button'
import { cx } from '../../../design-system/classNames'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { BookMoreMenu } from './BookMoreMenu'
import styles from './BookStatusLine.module.css'

export interface BookStatusLineProps {
  /** « Brouillon » or « Validé ». */
  readonly badge: string
  /** The draft in a line: its pages, its photographs, its style. */
  readonly summary: string
  readonly validated: boolean
  /** « Actualisation… » while the plan is read again, nothing otherwise. */
  readonly busy: string
  /** What to do on the book when nothing is touched (no hint once a photograph is open). */
  readonly hint: string | null
  /** Opens the drawer of the photographs left out; absent while the book is validated. */
  readonly tray: {
    readonly total: number
    readonly open: boolean
    readonly onToggle: () => void
  } | null
  /** « Revenir au livre automatique »; absent while the book is validated. */
  readonly onRevert: (() => void) | null
}

/**
 * What sits on the thin bar under the book, beside its arrows (the editor's, and the full-page mode's): the
 * hint, the button of the photographs left out with their count, the state of the draft and the way back to
 * the automatic book. Presentation only: every figure and every action is given.
 */
export function BookStatusLine({
  badge,
  summary,
  validated,
  busy,
  hint,
  tray,
  onRevert,
}: BookStatusLineProps) {
  const t = useTranslations()
  const e = t.bookEditor
  return (
    <>
      {hint === null ? null : <p className={styles['hint']}>{hint}</p>}
      {tray === null ? null : (
        <Button
          variant="secondary"
          size="sm"
          aria-expanded={tray.open}
          aria-controls={tray.open ? 'book-tray' : undefined}
          onClick={tray.onToggle}
        >
          {e.trayTitle}
          <span className={styles['total']}>{tray.total}</span>
        </Button>
      )}
      <p className={styles['info']}>
        <span className={cx(styles['badge'], validated && styles['done'])}>{badge}</span>
        {summary === '' ? null : ` · ${summary}`}
        <span className={styles['busy']} role="status">
          {busy}
        </span>
      </p>
      {onRevert === null ? null : (
        <BookMoreMenu
          className={styles['more']}
          actions={[{ label: e.revert, onSelect: onRevert }]}
        />
      )}
    </>
  )
}
