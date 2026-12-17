import type { SiteClientStatsDto, SiteEventStatsDto, SiteLocaleCountsDto } from '../../lib/api/dto'

/**
 * What the client card prints, derived from the server's counts. Pure, so each rule is a test:
 * a division by zero is a dash, never `NaN` or `Infinity` on an operator's screen.
 */

export type ClientTotals = SiteClientStatsDto['totals']

/** `part` of `whole` as 0-100, `null` when there is no whole. */
export const sharePercent = (part: number, whole: number): number | null =>
  whole <= 0 ? null : Math.round((part / whole) * 100)

/** `total / count`, `null` when there is nothing to divide by. */
export const average = (total: number, count: number): number | null =>
  count <= 0 ? null : total / count

/** The part of the guests who sent at least one photograph or clip, 0-100. */
export const senderShare = (totals: ClientTotals): number | null =>
  sharePercent(totals.senders, totals.guests)

/** Photographs and clips each sender sent (a host's own are not a guest's). */
export const sendsPerSender = (totals: ClientTotals): number | null =>
  average(totals.photos - totals.hostPhotos + totals.clips, totals.senders)

export const reactionsPerPhoto = (totals: ClientTotals): number | null =>
  average(totals.reactions, totals.photos + totals.clips)

/** The length of the clips as whole minutes, or whole seconds under a minute. */
export const clipLength = (
  ms: number,
): { readonly unit: 'minutes' | 'seconds'; readonly value: number } =>
  ms >= 60_000
    ? { unit: 'minutes', value: Math.round(ms / 60_000) }
    : { unit: 'seconds', value: Math.round(ms / 1_000) }

export interface LocaleShare {
  readonly locale: keyof SiteLocaleCountsDto
  readonly percent: number
}

/** The languages guests arrived in, biggest first, those nobody used left out. `null` when not counted. */
export const localeShares = (counts: SiteLocaleCountsDto | null): readonly LocaleShare[] | null => {
  if (counts === null) return null
  const entries = (Object.entries(counts) as [keyof SiteLocaleCountsDto, number][]).filter(
    ([, count]) => count > 0,
  )
  const total = entries.reduce((sum, [, count]) => sum + count, 0)
  return entries
    .sort((a, b) => b[1] - a[1])
    .map(([locale, count]) => ({ locale, percent: Math.round((count / total) * 100) }))
}

/** The figures of each event by id, for the table to look up; an event the server did not cover has none. */
export const statsByEvent = (
  stats: SiteClientStatsDto | null,
): ReadonlyMap<string, SiteEventStatsDto> =>
  new Map((stats?.events ?? []).map((row) => [row.eventId, row]))

/** The busiest 15-minute slot of a rhythm. */
export const rhythmPeak = (rhythm: readonly number[]): number => Math.max(0, ...rhythm)
