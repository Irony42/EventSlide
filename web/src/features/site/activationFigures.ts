import type { SiteActivationDto } from '../../lib/api/dto'

export type FunnelKey =
  | 'accountsCreated'
  | 'accountsWithEvent'
  | 'eventsCreated'
  | 'eventsWithGuestPhoto'
  | 'eventsFinished'
  | 'eventsShared'

/** One line of the funnel: how many reached the step, and what share of its block's first line that is. */
export interface FunnelLine {
  readonly key: FunnelKey
  readonly count: number
  /** 0 to 100, one decimal at most; `null` when the block's first line is zero (no share to speak of). */
  readonly share: number | null
}

/** The share of `whole` that `part` is, 0 to 100, or `null` when there is no whole to take it of. */
export const shareOf = (part: number, whole: number): number | null =>
  whole <= 0 ? null : Math.round((part / whole) * 1000) / 10

const lines = (counts: readonly (readonly [FunnelKey, number])[]): readonly FunnelLine[] => {
  const first = counts[0]?.[1] ?? 0
  return counts.map(([key, count]) => ({ key, count, share: shareOf(count, first) }))
}

/** The two blocks of the funnel, each line a share of its own block's first line. */
export const funnelBlocks = (
  funnel: SiteActivationDto,
): { readonly accounts: readonly FunnelLine[]; readonly events: readonly FunnelLine[] } => ({
  accounts: lines([
    ['accountsCreated', funnel.accounts.created],
    ['accountsWithEvent', funnel.accounts.withEvent],
  ]),
  events: lines([
    ['eventsCreated', funnel.events.created],
    ['eventsWithGuestPhoto', funnel.events.withGuestPhoto],
    ['eventsFinished', funnel.events.finished],
    ['eventsShared', funnel.events.shared],
  ]),
})
