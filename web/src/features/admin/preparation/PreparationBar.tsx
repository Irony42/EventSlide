import { cx } from '../../../design-system/classNames'
import type { Cell } from './preparationView'
import styles from './PreparationBar.module.css'

/**
 * One cell per required line, filled when it is done and half filled when the rehearsal's wall is open and its
 * photo not yet shown (spec 41). Drawn for the eye only: the count in words beside it is what is read.
 */
export function PreparationBar({
  cells,
  className,
}: {
  readonly cells: readonly Cell[]
  readonly className?: string | undefined
}) {
  return (
    <span className={cx(styles['bar'], className)} aria-hidden="true">
      {cells.map((cell) => (
        <span key={cell.key} className={styles['cell']} data-state={cell.state} />
      ))}
    </span>
  )
}
