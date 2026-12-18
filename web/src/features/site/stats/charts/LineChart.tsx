import { useTranslations } from '../../../../lib/i18n/useTranslations'
import { colorOf, type ChartColor } from './chartColors'
import { niceCeiling, ticksUpTo } from './chartScale'
import styles from './charts.module.css'

export interface LinePoint {
  /** The abscissa, in whatever unit `formatX` reads (milliseconds since the epoch for a time axis). */
  readonly x: number
  readonly y: number
}

export interface LineChartProps {
  readonly points: readonly LinePoint[]
  /** What a screen reader hears: the chart's subject and its range. Required: an `<svg>` says nothing by itself. */
  readonly label: string
  /** The top of the axis. Defaults to a round number above the largest value. */
  readonly max?: number
  /** Gridlines and their labels; none by default. Ignored when `compact`. */
  readonly ticks?: readonly number[]
  /** A value as text, for the axis and the tooltip. */
  readonly formatY: (value: number) => string
  /** An abscissa as text, for the tooltip and the first, middle and last labels of the axis. */
  readonly formatX: (x: number) => string
  readonly color?: ChartColor
  /** A mini-curve for a gauge: no axis, no labels, a short box. The tooltip stays. */
  readonly compact?: boolean
}

/** The separator of an SVG `points` list. */
const POINT_SEPARATOR = ' '
const WIDTH = 480
const FULL_HEIGHT = 150
const COMPACT_HEIGHT = 56
const LEFT = 48
const COMPACT_LEFT = 2
const BOTTOM = 20
const TOP = 6
const RIGHT = 4
/** The width of one character of an axis label, in the chart's own units (12 px text), and the room kept between two labels. */
const CHAR_WIDTH = 7
const LABEL_GAP = 12
/** The dot that stands for a curve of a single point. */
const DOT_RADIUS = 3

/**
 * A filled line over time, drawn in SVG with no library (spec 44). One series, one axis: two measures
 * with two units are two charts. Each point carries a native tooltip (`<title>`) and the whole figure an
 * `aria-label`.
 */
export function LineChart({
  points,
  label,
  max,
  ticks,
  formatY,
  formatX,
  color = 'accent',
  compact = false,
}: LineChartProps) {
  const t = useTranslations()
  const first = points.at(0)
  const last = points.at(-1)
  const ys = points.map((point) => point.y)
  const summary =
    last === undefined
      ? label
      : t.siteStats.chartSummary(
          label,
          formatY(Math.min(...ys)),
          formatY(Math.max(...ys)),
          formatY(last.y),
        )
  const height = compact ? COMPACT_HEIGHT : FULL_HEIGHT
  const left = compact ? COMPACT_LEFT : LEFT
  const bottom = compact ? 2 : BOTTOM
  const ceiling = max ?? niceCeiling(Math.max(0, ...points.map((point) => point.y)))
  const gridlines = compact ? [] : (ticks ?? ticksUpTo(ceiling, 4))
  const span = first === undefined || last === undefined ? 1 : Math.max(1, last.x - first.x)
  const x = (value: number): number =>
    left + (((value - (first?.x ?? 0)) / span) * (WIDTH - left - RIGHT) || 0)
  const y = (value: number): number =>
    TOP + (height - TOP - bottom) * (1 - Math.min(1, Math.max(0, value / ceiling)))
  const line = points
    .map((point) => `${x(point.x).toFixed(1)},${y(point.y).toFixed(1)}`)
    .join(POINT_SEPARATOR)
  const stroke = colorOf(color)
  const step = points.length > 1 ? (WIDTH - left - RIGHT) / (points.length - 1) : WIDTH - left

  // The same instant at both ends (one point, or all of them within the same minute) is one label, not two
  // drawn on top of each other.
  const sameEnds = first !== undefined && last !== undefined && formatX(first.x) === formatX(last.x)
  const axisLabels =
    compact || first === undefined || last === undefined ? [] : sameEnds ? [first] : [first, last]
  // The middle label is the point nearest to the middle of the span, and only when it has room: a short
  // span of a few points would otherwise print the middle and the end labels on top of each other.
  const middle =
    compact || first === undefined || last === undefined
      ? undefined
      : points.reduce((nearest, point) =>
          Math.abs(point.x - (first.x + last.x) / 2) < Math.abs(nearest.x - (first.x + last.x) / 2)
            ? point
            : nearest,
        )
  const widthOf = (point: LinePoint): number => formatX(point.x).length * CHAR_WIDTH
  if (!sameEnds && middle !== undefined && first !== undefined && last !== undefined) {
    const room =
      x(middle.x) - widthOf(middle) / 2 - (x(first.x) + widthOf(first)) >= LABEL_GAP &&
      x(last.x) - widthOf(last) - (x(middle.x) + widthOf(middle) / 2) >= LABEL_GAP
    if (room) axisLabels.splice(1, 0, middle)
  }

  const fewPoints = points.length < 2

  return (
    <>
      <svg
        className={styles['chart']}
        viewBox={`0 0 ${WIDTH} ${height}`}
        role="img"
        aria-label={summary}
      >
        <g className={styles['axis']}>
          {gridlines.map((tick) => (
            <g key={tick}>
              <line
                className={styles['grid']}
                x1={left}
                x2={WIDTH - RIGHT}
                y1={y(tick)}
                y2={y(tick)}
              />
              <text x={left - 6} y={y(tick) + 4} textAnchor="end">
                {formatY(tick)}
              </text>
            </g>
          ))}
          {axisLabels.map((point, index) => (
            <text
              key={point.x}
              x={x(point.x)}
              y={height - 4}
              textAnchor={
                index === 0 ? 'start' : index === axisLabels.length - 1 ? 'end' : 'middle'
              }
            >
              {formatX(point.x)}
            </text>
          ))}
        </g>
        {first === undefined || last === undefined ? null : (
          <>
            <polygon
              points={`${x(first.x)},${height - bottom} ${line} ${x(last.x)},${height - bottom}`}
              fill={stroke}
              className={styles['area']}
            />
            <polyline points={line} className={styles['line']} stroke={stroke} />
          </>
        )}
        {fewPoints && first !== undefined ? (
          <circle cx={x(first.x)} cy={y(first.y)} r={DOT_RADIUS} fill={stroke} />
        ) : null}
        {points.map((point) => (
          <rect
            key={point.x}
            className={styles['hit']}
            x={x(point.x) - step / 2}
            y={TOP}
            width={step}
            height={height - TOP - bottom}
          >
            <title>{`${formatX(point.x)}\n${formatY(point.y)}`}</title>
          </rect>
        ))}
      </svg>
      {fewPoints && !compact ? (
        <p className={styles['chartNote']}>{t.siteStats.firstMeasures}</p>
      ) : null}
    </>
  )
}
