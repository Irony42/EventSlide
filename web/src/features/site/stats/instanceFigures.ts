import type {
  SiteStatsDto,
  StatsChangeDto,
  StatsLocale,
  StatsLocaleCounts,
  StatsSignupStatus,
} from '../../../lib/api/dto'
import type { Column } from './charts'

/**
 * The figures of the instance-statistics sections (spec 44), worked out from the answer so that no
 * component computes anything: ratios, shares, rows in their order, the grid of the heatmap. Words and
 * number formats stay with the caller; what comes back is numbers, keys and `null` for "nothing to say".
 */

export const STATS_LOCALES: readonly StatsLocale[] = ['fr', 'en', 'de', 'es', 'it', 'nl', 'pt']
export const SIGNUP_ORDER: readonly StatsSignupStatus[] = [
  'approved',
  'pending',
  'refused',
  'expired',
  'unconfirmed',
  'approving',
]

/** `part / whole`, or `null` when there is no whole. */
export const ratio = (part: number, whole: number): number | null =>
  whole > 0 ? part / whole : null

/** A ratio rounded to `digits` decimals, or `null`. */
export const roundedRatio = (part: number, whole: number, digits: number): number | null => {
  const value = ratio(part, whole)
  return value === null ? null : Math.round(value * 10 ** digits) / 10 ** digits
}

export interface ChangeView {
  readonly direction: StatsChangeDto['direction']
  /** The size of the move; `null` from zero (an increase that has no percentage). */
  readonly percent: number | null
}

/** What to say of a move against the period before, or `null` when there is nothing to compare with. */
export const changeView = (change: StatsChangeDto | undefined | null): ChangeView | null =>
  change === undefined || change === null
    ? null
    : { direction: change.direction, percent: change.percent }

/** Whole hours and minutes of a video duration. */
export const clipDuration = (seconds: number): { hours: number; minutes: number } => ({
  hours: Math.floor(seconds / 3600),
  minutes: Math.floor((seconds % 3600) / 60),
})

/** The languages with at least one count, largest first (ties in the app's own order). */
export const languageRows = (
  counts: StatsLocaleCounts,
): readonly { readonly key: StatsLocale; readonly value: number }[] =>
  STATS_LOCALES.map((key, order) => ({ key, value: counts[key], order }))
    .filter((row) => row.value > 0)
    .sort((a, b) => b.value - a.value || a.order - b.order)
    .map(({ key, value }) => ({ key, value }))

/** The share of the guests who read each language, against the hosts who write it (the pair that the callout reads). */
export const guestsAgainstHosts = (
  languages: SiteStatsDto['languages'],
  key: StatsLocale,
): { readonly guestShare: number; readonly hosts: number; readonly hostsTotal: number } | null => {
  if (languages.guests === null) return null
  const total = STATS_LOCALES.reduce((sum, code) => sum + languages.guests![code], 0)
  const share = ratio(languages.guests[key], total)
  if (share === null) return null
  const hostsTotal = STATS_LOCALES.reduce((sum, code) => sum + languages.hosts[code], 0)
  return { guestShare: share, hosts: languages.hosts[key], hostsTotal }
}

/** The grid of the heatmap: seven rows (Monday first) of 24 hours, in media per hour (the server sends it times 100). */
export const heatGrid = (heatmap: SiteStatsDto['heatmap']): number[][] => {
  const grid = Array.from({ length: 7 }, () => new Array<number>(24).fill(0))
  for (const cell of heatmap) {
    const row = grid[cell.weekday]
    if (row !== undefined && cell.hour >= 0 && cell.hour < 24)
      row[cell.hour] = cell.average100 / 100
  }
  return grid
}

/** One label every third hour, empty in between, so a 24-column row stays readable on a phone. */
export const hourLabels = (): string[] =>
  Array.from({ length: 24 }, (_, hour) => (hour % 3 === 0 ? String(hour) : ''))

/**
 * The columns of the daily chart. `label` names the day for the tooltip; about six columns carry an axis
 * label, the first and then evenly spaced, so that a year of days does not print a year of labels.
 */
export const dailyColumns = (
  daily: SiteStatsDto['daily'],
  formatDay: (iso: string) => string,
): Column[] => {
  const every = Math.max(1, Math.ceil(daily.length / 6))
  return daily.map((entry, index) => ({
    key: entry.day,
    label: formatDay(entry.day),
    values: [entry.photos, entry.clips],
    ...(index % every === 0 ? { axisLabel: formatDay(entry.day) } : {}),
  }))
}

/** The day with the most media, for the chart's text alternative. */
export const busiestDay = (
  daily: SiteStatsDto['daily'],
): { readonly day: string; readonly total: number } | null => {
  let best: { day: string; total: number } | null = null
  for (const entry of daily) {
    const total = entry.photos + entry.clips
    if (total > 0 && (best === null || total > best.total)) best = { day: entry.day, total }
  }
  return best
}

/** The two ends of a size bucket: `1-49` is 1 to 49, `1000+` is 1000 and more; `null` for anything else. */
export const bucketBounds = (
  bucket: string,
): { readonly from: number; readonly to: number | null } | null => {
  const match = /^(\d+)(?:-(\d+)|(\+))$/.exec(bucket)
  if (match === null) return null
  return { from: Number(match[1]), to: match[3] === '+' ? null : Number(match[2]) }
}

/** `part / whole` held to 0 to 1: two populations counted over a period need not be nested, a share must not pass 100 %. */
export const cappedRatio = (part: number, whole: number): number | null => {
  const value = ratio(part, whole)
  return value === null ? null : Math.min(1, value)
}

/** The busiest weekday and hour of the grid, and the media of a whole week on average; `null` when empty. */
export const heatSummary = (
  grid: readonly (readonly number[])[],
): {
  readonly row: number
  readonly hour: number
  readonly peak: number
  readonly perWeek: number
} | null => {
  let best: { row: number; hour: number; peak: number } | null = null
  let perWeek = 0
  grid.forEach((cells, row) =>
    cells.forEach((value, hour) => {
      perWeek += value
      if (value > 0 && (best === null || value > best.peak)) best = { row, hour, peak: value }
    }),
  )
  return best === null
    ? null
    : { ...(best as { row: number; hour: number; peak: number }), perWeek }
}

/** The share (0 to 1) of the evenings that stay under the small-evening ceiling, or `null` with none. */
export const smallShare = (small: SiteStatsDto['sizes']['smallEvenings']): number | null =>
  ratio(small.events, small.of)

/** The hosts' mean rating, out of 5 with one decimal, or `null` with no rating. */
export const ratingOf = (averageRating10: number | null): number | null =>
  averageRating10 === null ? null : averageRating10 / 10

/** Whether the guests' languages have never been counted (`null` from the server). */
export const guestLanguagesCounted = (languages: SiteStatsDto['languages']): boolean =>
  languages.guests !== null

/** The language other than French that most guests read, for the callout set against the hosts who write it. */
export const calloutLanguage = (languages: SiteStatsDto['languages']): StatsLocale | null => {
  if (languages.guests === null) return null
  const best = languageRows(languages.guests).find((row) => row.key !== 'fr')
  return best === undefined ? null : best.key
}

/** The first letter in capitals, in the reader's language ("français" becomes "Français"). */
export const capitalized = (text: string, locale: string): string =>
  text === '' ? text : text.charAt(0).toLocaleUpperCase(locale) + text.slice(1)
