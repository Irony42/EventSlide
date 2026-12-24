import { Icon } from '../../../design-system/components/Icon'
import { cx } from '../../../design-system/classNames'
import type { SortDirection } from '../clientOrder'
import styles from './SortableHeader.module.css'

export interface SortableHeaderProps {
  readonly label: string
  /** Which way the table is sorted by this column, or `null` when it is sorted by another. */
  readonly sorted: SortDirection | null
  readonly onSort: () => void
}

/**
 * A column header that sorts its table: a real button inside the `<th>`, so the keyboard reaches it
 * and the column keeps its name. `aria-sort` is on the sorted column alone, and says in words what
 * the arrow shows.
 */
export function SortableHeader({ label, sorted, onSort }: SortableHeaderProps) {
  return (
    <th scope="col" aria-sort={sorted ?? undefined}>
      <button
        type="button"
        className={cx(styles['button'], sorted === null ? undefined : styles['sorted'])}
        onClick={onSort}
      >
        {label}
        <Icon
          name="chevron"
          size="sm"
          className={cx(styles['arrow'], sorted === 'ascending' ? styles['up'] : undefined)}
        />
      </button>
    </th>
  )
}
