import type { CSSProperties } from 'react'
import { HEAT_COLORS } from './chartColors'
import { heatStep } from './chartScale'
import styles from './charts.module.css'

export interface HeatmapProps {
  /** One label per row (the weekdays). */
  readonly rowLabels: readonly string[]
  /** One label per column, or `''` for a column that carries none (every third hour, say). */
  readonly columnLabels: readonly string[]
  /** `values[row][column]`. */
  readonly values: readonly (readonly number[])[]
  readonly label: string
  /** The tooltip of one cell. */
  readonly tooltip: (row: number, column: number, value: number) => string
  readonly lessLabel: string
  readonly moreLabel: string
}

/**
 * A grid of cells on a five-step blue ramp (spec 44), the weekday-by-hour heatmap. Each cell has a native
 * tooltip; the grid has one `aria-label` and the ramp is explained underneath by "less" and "more".
 */
export function Heatmap({
  rowLabels,
  columnLabels,
  values,
  label,
  tooltip,
  lessLabel,
  moreLabel,
}: HeatmapProps) {
  const max = Math.max(0, ...values.flat())
  return (
    <div>
      <div
        className={styles['heat']}
        role="img"
        aria-label={label}
        style={{ '--heat-columns': columnLabels.length } as CSSProperties}
      >
        <span />
        {columnLabels.map((text, column) => (
          <span key={column} className={styles['heatColumn']}>
            {text}
          </span>
        ))}
        {rowLabels.map((rowLabel, row) => (
          <HeatRow
            key={rowLabel}
            rowLabel={rowLabel}
            cells={values[row] ?? []}
            max={max}
            tooltip={(column, value) => tooltip(row, column, value)}
          />
        ))}
      </div>
      <div className={styles['scale']} aria-hidden="true">
        {lessLabel}
        {HEAT_COLORS.map((color) => (
          <i key={color} className={styles['scaleStep']} style={{ background: color }} />
        ))}
        {moreLabel}
      </div>
    </div>
  )
}

function HeatRow({
  rowLabel,
  cells,
  max,
  tooltip,
}: {
  readonly rowLabel: string
  readonly cells: readonly number[]
  readonly max: number
  readonly tooltip: (column: number, value: number) => string
}) {
  return (
    <>
      <span>{rowLabel}</span>
      {cells.map((value, column) => (
        <span
          key={column}
          className={styles['heatCell']}
          style={{ background: HEAT_COLORS[heatStep(value, max)] }}
          title={tooltip(column, value)}
        />
      ))}
    </>
  )
}
