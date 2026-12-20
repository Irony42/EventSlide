import type { EventLanguage } from '../events/eventLanguage'
import type { BookPlan } from './bookPlan'
import { CURVE_TEXTS, clockOf, photosOf, tight, type CurveUnit } from './bookCurveTexts'
import { localParts } from './bookTime'

/** A quarter of an hour, in milliseconds: the width of one bin of the plan's `histogram`. */
export const QUARTER_MS = 15 * 60_000
/** The host is offered the curve from this many photographs (spec 49, section 5: not on by default). */
export const CURVE_OFFERED_FROM = 60
/** Three days of quarters: past it the curve is drawn by the hour. */
export const HOURLY_ABOVE = 96 * 3
/** The longest histogram the plan holds (its schema's ceiling): twenty days of quarters. */
export const MAX_QUARTERS = 2000
/** Where the chart sits on the cut page, in percent: under the subtitle, over the caption. */
export const CURVE_CHART = { x: 10, y: 31, w: 80, h: 50 } as const
/** The share of the chart's height the axis labels take (the bars are above them). */
export const CURVE_AXIS = 0.12
/** The most hours the axis names, so that the labels never touch. */
const MAX_TICKS = 6

/**
 * The photographs of the evening per quarter of an hour (spec 49, PR 5). `times` are the arrival times of `input.photos`
 * (the published ones: a photograph taken out, a guest erased, never counts). The first bin starts on the quarter before
 * the first photograph; an empty stretch stays at 0 (nothing is smoothed). Answers `null` for no photograph at all, or for
 * an album spread over more than twenty days (no curve is made then).
 */
export const histogramOf = (
  times: readonly number[],
): { readonly histogram: number[]; readonly start: number } | null => {
  if (times.length === 0 || times.some((time) => !Number.isFinite(time))) return null
  let first = Infinity
  let last = -Infinity
  for (const time of times) {
    if (time < first) first = time
    if (time > last) last = time
  }
  const start = Math.floor(first / QUARTER_MS) * QUARTER_MS
  const bins = Math.floor((last - start) / QUARTER_MS) + 1
  if (bins > MAX_QUARTERS) return null
  const histogram = new Array<number>(bins).fill(0)
  for (const time of times) histogram[Math.floor((time - start) / QUARTER_MS)]! += 1
  return { histogram, start }
}

/** One label of the axis: the bar it stands under, and the hour it names. */
export interface CurveTick {
  readonly bar: number
  readonly label: string
}

/** What a drawing needs to put the curve on a page, whichever the style: the bars, the axis and the words. */
export interface CurveView {
  readonly unit: CurveUnit
  readonly bars: readonly number[]
  readonly max: number
  /** The index of the highest bar (the first of equals). */
  readonly peak: number
  readonly ticks: readonly CurveTick[]
  readonly title: string
  readonly subtitle: string
  /** "Le pic : 22 h 15, 41 photos en un quart d’heure. Au total, 220 photos." */
  readonly caption: string
  /** The two lines of the annotation over the peak: "41 photos" and "à 22 h 15" (the second is the clock alone in some languages). */
  readonly peakCount: string
  readonly peakTime: string
  /** What a screen reader says. */
  readonly label: string
}

/**
 * The curve a plan holds, in the book's zone and language, or `null` when it holds none. A long evening (over three days) is
 * drawn by the hour: the bars of a clock hour are added up. The sum of the bars is the sum of the plan's histogram.
 */
export const curveViewOf = (
  plan: Pick<BookPlan, 'histogram' | 'histogramStart'>,
  timeZone: string,
  language: EventLanguage,
): CurveView | null => {
  const { histogram, histogramStart: start } = plan
  if (histogram === undefined || start === undefined || histogram.length === 0) return null
  const texts = CURVE_TEXTS[language]
  const hourly = histogram.length > HOURLY_ABOVE
  const unit: CurveUnit = hourly ? 60 : 15
  const startMinute = localParts(start, timeZone).minute
  // By the hour, the quarters before the first whole hour are counted in the hour they belong to.
  const pad = hourly ? Math.floor(startMinute / 15) : 0
  const barStart = start - pad * QUARTER_MS
  const quarters = [...new Array<number>(pad).fill(0), ...histogram]
  const bars: number[] = []
  const step = hourly ? 4 : 1
  for (let i = 0; i < quarters.length; i += step) {
    bars.push(quarters.slice(i, i + step).reduce((sum, count) => sum + count, 0))
  }
  const width = unit * 60_000
  const max = Math.max(...bars)
  const peak = bars.indexOf(max)
  const total = bars.reduce((sum, count) => sum + count, 0)

  // The hours that carry a label: the whole ones, as few as keep them apart.
  const wholes: { readonly bar: number; readonly hour: number }[] = []
  bars.forEach((_, bar) => {
    const parts = localParts(barStart + bar * width, timeZone)
    if (parts.minute === 0) wholes.push({ bar, hour: parts.hour })
  })
  // An evening that never crosses a whole hour still names where it starts.
  if (wholes.length === 0) {
    const first = localParts(barStart, timeZone)
    wholes.push({ bar: 0, hour: first.hour })
  }
  const every = Math.max(1, Math.ceil(wholes.length / MAX_TICKS))
  const ticks = wholes
    .filter((_, i) => i % every === 0)
    .map(({ bar, hour }) => ({ bar, label: texts.tick(hour) }))
    // The hour that comes twice when the clocks go back is named once.
    .filter((tick, i, all) => i === 0 || tick.label !== all[i - 1]!.label)

  const at = (ms: number): string => {
    const parts = localParts(ms, timeZone)
    return clockOf(parts.hour, parts.minute, language)
  }
  const from = at(barStart)
  const to = at(barStart + bars.length * width)
  const time = at(barStart + peak * width)
  const peakCount = photosOf(max, language)
  return {
    unit,
    bars,
    max,
    peak,
    ticks,
    title: texts.title,
    subtitle: texts.subtitle(unit, from, to),
    caption: texts.caption(unit, time, peakCount, photosOf(total, language)),
    peakCount,
    peakTime: tight(time),
    label: texts.label(unit, time, peakCount),
  }
}
