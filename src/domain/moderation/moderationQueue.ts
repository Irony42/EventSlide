import { compareIds } from '../shared/ordering'
import { canTransition, type PhotoStatus } from '../photos/photoStatus'
import { DomainError } from '../shared/errors'
import type { PhotoId } from '../shared/ids'
import { err, ok, type Result } from '../shared/result'
import { targetStatusFor, type ModerationDecision } from './moderationDecision'

/**
 * The moderation queue: ordering, paging, focus and batch rules as pure functions.
 *
 * Written against the smallest shape the rules need rather than against the `Photo`
 * entity. The host works through hundreds of rows on a laptop while more arrive over
 * SSE, and not one of these decisions needs a photo's hash, dimensions or author — so
 * a repository can project just these four columns out of the
 * `(event_id, status, created_at DESC)` index, the React list can hold the same shape,
 * and every rule below is testable with literals.
 */

export interface QueueItem {
  readonly id: PhotoId
  readonly status: PhotoStatus
  readonly createdAt: Date
  /** The instant of the last decision on the photograph, when it has one (spec 39). */
  readonly reviewedAt?: Date | null
}

/** The console's tabs. `all` is the album view rather than a moderation view. */
export type QueueFilter = PhotoStatus | 'all'

/**
 * `recentlyDecided` (spec 39): newest decision first, which for the published tab is the order the photographs
 * went up in, falling back to the upload time for a row with no review.
 */
export type QueueOrder = 'oldestFirst' | 'newestFirst' | 'recentlyDecided'

export interface QueueRequest {
  readonly filter: QueueFilter
  readonly order: QueueOrder
  /**
   * Absent means "no page limit". Spelled `| undefined` rather than left implicit
   * because `exactOptionalPropertyTypes` would otherwise refuse the object the HTTP
   * layer builds from a query string in which the parameter was simply not sent.
   */
  readonly limit?: number | undefined
}

export interface BulkPartition {
  readonly applicable: readonly PhotoId[]
  readonly skipped: readonly PhotoId[]
}

/**
 * Oldest first while moderating: a guest waiting next to the projector for their photo
 * must not be starved by the ten that arrived after it. On every other tab the host is
 * looking at what just happened, so newest first.
 */
export const defaultOrderFor = (filter: QueueFilter): QueueOrder =>
  filter === 'pending' ? 'oldestFirst' : 'newestFirst'

/**
 * Generic over the row, not over the rule.
 *
 * The rules below read the four columns of {@link QueueItem} and nothing else, but a
 * caller assembling a read model has more on each row — the moderation console carries
 * the caption text and the sender's name, because a host decides what goes on a wall in
 * front of a room. Handing those rows back unchanged is what lets a caller order once;
 * narrowing them to `QueueItem` here would force a second lookup by id after the sort,
 * and a lookup has a miss case that this join does not.
 */
export const filterQueue = <T extends QueueItem>(
  items: readonly T[],
  filter: QueueFilter,
): readonly T[] => {
  if (filter === 'all') return items
  return items.filter((item) => item.status === filter)
}

/**
 * Never sorts the caller's array in place: the queue arrives as React state, and
 * mutating a prop is how a list stops re-rendering while the photos keep coming.
 *
 * Ties are broken by id — ascending in both directions — instead of being left to the
 * sort's discretion, so two moderators looking at the same batch of same-second
 * arrivals see the same order and the keyboard "next" lands on the same photo on both
 * laptops. There is no equal case to model: an id is unique within an event, so the
 * same id twice would be a corrupt read rather than an ordering question.
 */
export const orderQueue = <T extends QueueItem>(
  items: readonly T[],
  order: QueueOrder,
): readonly T[] => {
  const direction = order === 'oldestFirst' ? 1 : -1
  const instantOf = (item: T): number =>
    (order === 'recentlyDecided' ? (item.reviewedAt ?? item.createdAt) : item.createdAt).getTime()
  return [...items].sort((left, right) => {
    const byArrival = instantOf(left) - instantOf(right)
    if (byArrival !== 0) return byArrival * direction
    return compareIds(left.id, right.id)
  })
}

export const buildQueue = <T extends QueueItem>(
  items: readonly T[],
  { filter, order, limit }: QueueRequest,
): Result<readonly T[], DomainError> => {
  // A page size of zero renders an empty console that looks like a lost queue, and a
  // fractional one silently truncates in `slice`. Both mean a caller built the query
  // wrong, so they are refused rather than interpreted.
  if (limit !== undefined && (!Number.isInteger(limit) || limit <= 0)) {
    return err(DomainError.invalid('moderation.limitInvalid', { limit }))
  }

  const ordered = orderQueue(filterQueue(items, filter), order)
  return ok(limit === undefined ? ordered : ordered.slice(0, limit))
}

/**
 * Split a bulk selection into what the decision can legally do and what it cannot.
 *
 * A batch must not fail as a whole. The host shift-clicks forty rows and presses
 * reject; two of them being unreachable from their current status is no reason to
 * refuse the other thirty-eight. The skipped ids come back so the console can say how
 * many were left alone instead of losing them quietly.
 *
 * A no-op counts as applicable, matching `Photo.transitionTo`: re-publishing something
 * already on the wall is exactly what the host asked for.
 */
export const partitionForBulk = (
  items: readonly QueueItem[],
  decision: ModerationDecision,
): BulkPartition => {
  const target = targetStatusFor(decision)
  const applicable: PhotoId[] = []
  const skipped: PhotoId[] = []

  for (const item of items) {
    if (canTransition(item.status, target)) applicable.push(item.id)
    else skipped.push(item.id)
  }

  return { applicable, skipped }
}
