import type { Locale } from '../../../lib/i18n/locale'
import type { UiText } from '../../../lib/i18n/translations'
import type { SiteServerDto } from '../../../lib/api/dto'

/** A no-break space, as a code point so that no review tool shows it as an ordinary one. */
export const NBSP = String.fromCodePoint(0x00a0)

/** Whole seconds between two instants, never negative. */
export const secondsBetween = (fromMs: number, toMs: number): number =>
  Math.max(0, Math.floor((toMs - fromMs) / 1000))

/** A span of seconds as the two coarsest units that matter: "2 j 6 h", "3 h 12 min", "8 min". */
export const durationText = (seconds: number, text: UiText['siteStats']['server']): string => {
  const minutes = Math.floor(seconds / 60)
  const hours = Math.floor(minutes / 60)
  const days = Math.floor(hours / 24)
  if (days > 0) return text.daysHours(days, hours % 24)
  if (hours > 0) return text.hoursMinutes(hours, minutes % 60)
  return text.minutes(minutes)
}

/** A load figure (the server sends it times 100) with two decimals, in the reader's language. */
export const loadText = (loadTimes100: number, locale: Locale): string =>
  (loadTimes100 / 100).toLocaleString(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })

/** A duration in milliseconds, with its unit. */
export const millisecondsText = (ms: number, locale: Locale): string =>
  `${ms.toLocaleString(locale)}${NBSP}ms`

/** The share (0 to 100) of `total` that `used` is, whole, 0 when there is no total. */
export const percentOf = (used: number, total: number): number =>
  total > 0 ? Math.round((used / total) * 100) : 0

/** The largest 99th-percentile loop delay of the last 24 hours, or the current one when there is no history yet. */
export const loopPeak = (server: SiteServerDto): number =>
  Math.max(server.loop.p99Ms, ...server.history.map((point) => point.loopP99Ms))

/** A moment of the 24-hour curves: the weekday and the time, in the reader's language. */
export const momentText = (ms: number, locale: Locale): string =>
  new Date(ms).toLocaleString(locale, { weekday: 'short', hour: '2-digit', minute: '2-digit' })

/** A day of the disk trend. */
export const dayText = (ms: number, locale: Locale): string =>
  new Date(ms).toLocaleDateString(locale, { day: 'numeric', month: 'short' })
