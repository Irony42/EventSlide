import { useCallback, useEffect, useState } from 'react'
import type { WallItemDto } from '../../../lib/api/dto'
import { reconcileFeed, type FeedRow } from '../liveFeed'
import type { PageActivity } from './usePageActivity'

/** How long a photograph that arrived live wears its slide-in class. */
export const SLIDE_IN_MS = 600

export interface LiveFeed {
  /** What is drawn: the adopted photographs, some of them retired (placeholders). */
  readonly rows: readonly FeedRow[]
  /** How many photographs of the latest answer are held back for the pill. */
  readonly incoming: number
  /** Ids that arrived in a live adoption, for the slide-in. Never filled by the first load. */
  readonly fresh: ReadonlySet<string>
  /** Brings the held photographs in and scrolls to the top (the pill). */
  readonly adopt: () => void
  /** The next answer is adopted whatever the scroll (the "Actualiser" button). */
  readonly adoptNext: () => void
}

interface Applied {
  readonly source: readonly WallItemDto[] | null
  readonly follow: boolean
  readonly nonce: number
  readonly rows: readonly FeedRow[]
  readonly incoming: number
  readonly fresh: ReadonlySet<string>
}

/**
 * How long a tap on "Actualiser" keeps the next answer forced. A read that failed brings no answer to
 * clear it, and a forced adoption minutes later, with the guest scrolled down, would move the content
 * under the thumb.
 */
export const ARMED_MS = 10_000

const NO_IDS: ReadonlySet<string> = new Set()

const prefersReducedMotion = (): boolean =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Decides, for each answer of the wall, what the guest's feed draws now (ADR 0026): `reconcileFeed`
 * with a `follow` of "visible, at the top, or asked for". The scalars of the answer (reactions, the
 * save switch, the reveal) do not come through here: they are read from the answer at once, so only
 * the list of photographs is held back.
 */
export const useLiveFeed = (
  items: readonly WallItemDto[] | null,
  activity: PageActivity,
): LiveFeed => {
  const follow = activity.visible && activity.atTop
  const [nonce, setNonce] = useState(0)
  const [armed, setArmed] = useState(false)
  const [applied, setApplied] = useState<Applied>({
    source: null,
    follow: false,
    nonce: 0,
    rows: [],
    incoming: 0,
    fresh: NO_IDS,
  })

  const answerChanged = items !== applied.source
  if (answerChanged || follow !== applied.follow || nonce !== applied.nonce) {
    const forced = nonce !== applied.nonce || (armed && answerChanged)
    const out = reconcileFeed({
      shown: applied.rows,
      fresh: items ?? [],
      follow: follow || forced,
    })
    const wasEmpty = applied.rows.length === 0
    const known = new Set(applied.rows.map((row) => row.item.id))
    // A live adoption: something was on screen and new ids came in with the answer.
    const arrived = wasEmpty
      ? NO_IDS
      : new Set(out.rows.filter((row) => !known.has(row.item.id)).map((row) => row.item.id))
    setApplied({
      source: items,
      follow,
      nonce,
      rows: out.rows,
      incoming: out.incoming,
      fresh: arrived.size === 0 ? applied.fresh : arrived,
    })
    if (armed && answerChanged && items !== null) setArmed(false)
  }

  // The slide-in class is worn for a moment only.
  const { fresh } = applied
  useEffect(() => {
    if (fresh.size === 0) return undefined
    const timer = setTimeout(() => {
      setApplied((current) => (current.fresh === fresh ? { ...current, fresh: NO_IDS } : current))
    }, SLIDE_IN_MS)
    return () => clearTimeout(timer)
  }, [fresh])

  // The tap is forgotten after a moment, whether or not an answer came.
  useEffect(() => {
    if (!armed) return undefined
    const timer = setTimeout(() => setArmed(false), ARMED_MS)
    return () => clearTimeout(timer)
  }, [armed])

  const adopt = useCallback(() => {
    setNonce((count) => count + 1)
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  }, [])
  const adoptNext = useCallback(() => setArmed(true), [])

  return { rows: applied.rows, incoming: applied.incoming, fresh, adopt, adoptNext }
}
