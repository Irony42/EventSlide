import type { WallItemDto } from '../../lib/api/dto'

/**
 * What the guest's feed draws while it is live (ADR 0026): the reconciliation of the photographs on
 * screen with the latest answer of the wall, as a pure function.
 *
 * The wall read stays the only source of data. A signal only says "read again"; this decides what
 * the new answer changes **under the thumb**. At the top of a visible page it is simply adopted. A
 * guest who has scrolled down is not moved: the photographs on screen keep their place and their
 * height, the new ones are counted for a pill, and one the host removed turns into a placeholder of
 * the same height (iOS Safari has no `overflow-anchor`, so nothing may be deleted above the thumb).
 */

/** A photograph as drawn, and whether the host has taken it off since it was adopted. */
export interface FeedRow {
  readonly item: WallItemDto
  /** Gone from the latest answer while the guest was scrolled: drawn as a placeholder, no image. */
  readonly retired: boolean
}

export interface Reconciled {
  readonly rows: readonly FeedRow[]
  /**
   * How many photographs of the latest answer are not on screen. Counted from the answer's own ids,
   * which the reveal gate already filtered, and **never from the number of signals**.
   */
  readonly incoming: number
}

const adopted = (fresh: readonly WallItemDto[]): Reconciled => ({
  rows: fresh.map((item) => ({ item, retired: false })),
  incoming: 0,
})

/**
 * How many photographs the wall read serves at most (`DEFAULT_WALL_WINDOW_SIZE` on the server). An
 * answer that is this long may have cut the oldest photographs off its tail: they slid out of the
 * window, the host did not remove them.
 */
export const WALL_WINDOW_SIZE = 200

export const reconcileFeed = ({
  shown,
  fresh,
  follow,
}: {
  readonly shown: readonly FeedRow[]
  readonly fresh: readonly WallItemDto[]
  /** The guest is looking at the top of a visible page, or asked for the news (a tap, "Actualiser"). */
  readonly follow: boolean
}): Reconciled => {
  // The first load, and the reveal of a held evening (the list was empty: no pill for "47 photos"),
  // adopt as they are, like a guest who is following.
  if (follow || shown.length === 0) return adopted(fresh)

  const freshIds = new Set(fresh.map((item) => item.id))
  const shownIds = new Set(shown.map((row) => row.item.id))
  // A full answer may have lost its tail to the window, not to the host: a photograph older than the
  // oldest one of the answer that is on screen is not known to be removed, so it is kept as it is.
  const lastSeen = shown.reduce(
    (last, row, index) => (freshIds.has(row.item.id) ? index : last),
    -1,
  )
  const mayHaveSlidOut = fresh.length >= WALL_WINDOW_SIZE
  return {
    // The item itself is kept: a caption changed meanwhile waits for the adoption, so no height moves.
    rows: shown.map((row, index) => ({
      item: row.item,
      retired: !freshIds.has(row.item.id) && !(mayHaveSlidOut && index > lastSeen),
    })),
    incoming: fresh.filter((item) => !shownIds.has(item.id)).length,
  }
}
