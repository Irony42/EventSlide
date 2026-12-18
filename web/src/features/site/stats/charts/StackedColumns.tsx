import { useLayoutEffect, useRef, useState } from 'react'
import { colorOf, type ChartColor } from './chartColors'
import { niceCeiling, ticksUpTo } from './chartScale'
import styles from './charts.module.css'

export interface ColumnSeries {
  readonly key: string
  /** Named in the legend and in every tooltip. */
  readonly label: string
  readonly color: ChartColor
}

export interface Column {
  readonly key: string
  /** The tooltip's first line, for example the day. */
  readonly label: string
  /** One value per series, in the order of `series`. */
  readonly values: readonly number[]
  /** A label under the column; only a few columns carry one. */
  readonly axisLabel?: string
}

export interface StackedColumnsProps {
  readonly columns: readonly Column[]
  /** From the bottom of a column to its top. */
  readonly series: readonly ColumnSeries[]
  readonly label: string
  readonly formatValue: (value: number) => string
}

const DEFAULT_WIDTH = 720
const HEIGHT = 220
const LEFT = 44
const TOP = 8
const BOTTOM = 24
const GAP = 3

/**
 * Stacked daily columns (spec 44): each column is the sum of its series, the legend names the series
 * and each column has one tooltip listing them. Drawn in SVG, scaled to the box.
 */
export function StackedColumns({ columns, series, label, formatValue }: StackedColumnsProps) {
  // One unit is one pixel: the axis text keeps the size of every other chart's whatever the width of
  // the card, and only the columns stretch. Before a width is known (first paint, a test), 720.
  const box = useRef<SVGSVGElement>(null)
  const [width, setWidth] = useState(DEFAULT_WIDTH)
  useLayoutEffect(() => {
    const svg = box.current
    if (svg === null || typeof ResizeObserver === 'undefined') return undefined
    const read = (): void => {
      const measured = Math.round(svg.getBoundingClientRect().width)
      if (measured > 0) setWidth(measured)
    }
    read()
    const watch = new ResizeObserver(read)
    watch.observe(svg)
    return () => watch.disconnect()
  }, [])
  const totals = columns.map((column) => column.values.reduce((sum, value) => sum + value, 0))
  const ceiling = niceCeiling(Math.max(0, ...totals))
  const step = (width - LEFT) / Math.max(1, columns.length)
  const barWidth = Math.max(1, step - GAP * 2)
  const y = (value: number): number => TOP + (HEIGHT - TOP - BOTTOM) * (1 - value / ceiling)

  return (
    <div>
      <ul className={styles['legend']}>
        {series.map((item) => (
          <li key={item.key}>
            <span className={styles['swatch']} style={{ background: colorOf(item.color) }} />
            {item.label}
          </li>
        ))}
      </ul>
      <svg
        ref={box}
        className={styles['chart']}
        viewBox={`0 0 ${width} ${HEIGHT}`}
        role="img"
        aria-label={label}
      >
        <g className={styles['axis']}>
          {ticksUpTo(ceiling, 4).map((tick) => (
            <g key={tick}>
              <line className={styles['grid']} x1={LEFT} x2={width} y1={y(tick)} y2={y(tick)} />
              <text x={LEFT - 8} y={y(tick) + 4} textAnchor="end">
                {formatValue(tick)}
              </text>
            </g>
          ))}
        </g>
        {columns.map((column, index) => {
          const left = LEFT + index * step + GAP
          let floor = 0
          const tooltip = [
            column.label,
            ...series.map((item, at) => `${item.label} : ${formatValue(column.values[at] ?? 0)}`),
          ].join('\n')
          return (
            <g key={column.key} className={styles['column']}>
              <rect
                className={styles['hit']}
                x={left - GAP}
                y={TOP}
                width={step}
                height={HEIGHT - TOP - BOTTOM}
              />
              {series.map((item, at) => {
                const value = column.values[at] ?? 0
                const bottom = y(floor)
                floor += value
                const top = y(floor)
                return value > 0 ? (
                  <rect
                    key={item.key}
                    x={left}
                    y={top}
                    width={barWidth}
                    height={Math.max(1, bottom - top - (at > 0 ? 2 : 0))}
                    fill={colorOf(item.color)}
                  />
                ) : null
              })}
              {column.axisLabel === undefined ? null : (
                <text
                  className={styles['axisText']}
                  x={left + barWidth / 2}
                  y={HEIGHT - 8}
                  textAnchor="middle"
                >
                  {column.axisLabel}
                </text>
              )}
              <title>{tooltip}</title>
            </g>
          )
        })}
      </svg>
    </div>
  )
}
