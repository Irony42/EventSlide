/**
 * The shared SVG charts of the operator's Statistics page (spec 44). Every section of the page, and the
 * client's own page, builds from these: no chart library, one set of tokens (`--chart-*`).
 *
 * - `LineChart`: one series over time, with an optional compact mode for a mini-curve.
 * - `StackedColumns`: daily columns stacked by series, with a legend.
 * - `BarList`: horizontal bars with share of total (languages, sources, sizes).
 * - `Heatmap`: weekday by hour on a five-step ramp.
 * - `Meter`: used against a ceiling, warning colour from 80 %.
 * - `StatTile` and `StatTiles`: a figure, its unit and hint.
 */
export { BarList, type BarListProps, type BarRow } from './BarList'
export { Heatmap, type HeatmapProps } from './Heatmap'
export { LineChart, type LineChartProps, type LinePoint } from './LineChart'
export { Meter, type MeterProps } from './Meter'
export {
  StackedColumns,
  type Column,
  type ColumnSeries,
  type StackedColumnsProps,
} from './StackedColumns'
export { StatTile, StatTiles, type StatTileProps } from './StatTile'
export type { ChartColor } from './chartColors'
export { niceCeiling, ticksUpTo, heatStep } from './chartScale'
