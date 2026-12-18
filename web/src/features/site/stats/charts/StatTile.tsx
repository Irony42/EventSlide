import type { ReactNode } from 'react'
import { cx } from '../../../../design-system/classNames'
import styles from './charts.module.css'

export interface StatTileProps {
  readonly label: string
  /** The figure. */
  readonly value: ReactNode
  /** A smaller unit or qualifier after the figure ("libres", "/ 12 places"). */
  readonly unit?: ReactNode
  /** One line under the figure. */
  readonly hint?: ReactNode
  /** A meter or a mini-curve under the hint. */
  readonly children?: ReactNode
}

/** One figure with its label, an optional unit and hint, and a gauge or mini-curve under it (spec 44). */
export function StatTile({ label, value, unit, hint, children }: StatTileProps) {
  return (
    <div className={styles['tile']}>
      <span className={styles['tileLabel']}>{label}</span>
      <span className={styles['tileValue']}>
        {value}
        {unit === undefined ? null : <span className={styles['tileUnit']}> {unit}</span>}
      </span>
      {hint === undefined ? null : <span className={styles['tileHint']}>{hint}</span>}
      {children}
    </div>
  )
}

/** The grid the tiles sit in; `wide` for the tiles that carry a curve. */
export function StatTiles({
  children,
  wide = false,
}: {
  readonly children: ReactNode
  readonly wide?: boolean
}) {
  return <div className={cx(styles['tiles'], wide && styles['tilesWide'])}>{children}</div>
}
