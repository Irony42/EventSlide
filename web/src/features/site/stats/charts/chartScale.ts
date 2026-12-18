/**
 * The arithmetic the shared charts have in common (spec 44): a round ceiling for an axis, the ticks under it,
 * and the step of the heatmap ramp a value falls in. Pure, so the edges are tested without a browser.
 */

/** The smallest "round" number at or above `value`: 1, 2, 2.5, 5 or 10 times a power of ten. */
export const niceCeiling = (value: number): number => {
  if (!Number.isFinite(value) || value <= 0) return 1
  const power = 10 ** Math.floor(Math.log10(value))
  const step = [1, 2, 2.5, 5, 10].find((candidate) => candidate * power >= value) ?? 10
  return step * power
}

/** `count + 1` evenly spaced ticks from 0 to `ceiling`, both included. */
export const ticksUpTo = (ceiling: number, count: number): readonly number[] =>
  Array.from({ length: count + 1 }, (_, index) => (ceiling * index) / count)

/** How many steps the heatmap ramp has above the empty cell (`--chart-seq-1` to `--chart-seq-5`). */
export const HEAT_STEPS = 5

export type HeatStep = 0 | 1 | 2 | 3 | 4 | 5

/**
 * The ramp step of `value` out of `max`: 0 for nothing (or under 5 % of the maximum, which would
 * otherwise read as "something"), then a square-root scale over five steps, so a quiet hour is still
 * told apart from an empty one.
 */
export const heatStep = (value: number, max: number): HeatStep => {
  if (max <= 0 || value < max * 0.05) return 0
  const raw = 1 + Math.floor(Math.sqrt(value / max) * (HEAT_STEPS - 0.001))
  return Math.min(HEAT_STEPS, raw) as HeatStep
}

/**
 * The share of a ceiling from which a gauge turns to the warning colour. **The same number as the server's
 * `GAUGE_WARNING_RATIO`** (`src/domain/site/serverHealth.ts`): `gaugeRatio.contract.test.ts` reads both and
 * fails if they differ, because `web` may not import the domain.
 */
export const GAUGE_WARNING_RATIO = 0.8
