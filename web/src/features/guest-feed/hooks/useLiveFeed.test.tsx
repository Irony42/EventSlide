import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { aWallItem } from '../../../testing/renderWithProviders'
import type { WallItemDto } from '../../../lib/api/dto'
import { ARMED_MS, SLIDE_IN_MS, useLiveFeed } from './useLiveFeed'
import type { PageActivity } from './usePageActivity'

const item = (id: string): WallItemDto => aWallItem({ id })
const AT_TOP: PageActivity = { visible: true, atTop: true }
const SCROLLED: PageActivity = { visible: true, atTop: false }
const HIDDEN: PageActivity = { visible: false, atTop: true }

interface Props {
  readonly items: readonly WallItemDto[] | null
  readonly activity: PageActivity
}

const mount = (initial: Props) =>
  renderHook(({ items, activity }: Props) => useLiveFeed(items, activity), {
    initialProps: initial,
  })
const idsOf = (rows: readonly { item: WallItemDto }[]) => rows.map((row) => row.item.id)

let scrollTo: ReturnType<typeof vi.fn>
const realMatchMedia = window.matchMedia
const realScrollTo = window.scrollTo
beforeEach(() => {
  scrollTo = vi.fn()
  window.scrollTo = scrollTo as unknown as typeof window.scrollTo
})
afterEach(() => {
  window.matchMedia = realMatchMedia
  window.scrollTo = realScrollTo
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('useLiveFeed', () => {
  it('draws the first load as it is, with no slide-in and no pill', () => {
    const view = mount({ items: [item('b'), item('a')], activity: AT_TOP })

    expect(idsOf(view.result.current.rows)).toEqual(['b', 'a'])
    expect(view.result.current.incoming).toBe(0)
    expect(view.result.current.fresh.size).toBe(0)
  })

  it('draws nothing until the wall has answered', () => {
    const view = mount({ items: null, activity: AT_TOP })

    expect(view.result.current.rows).toEqual([])
  })

  it('a photo that arrives at the top is adopted and slides in for a moment', () => {
    vi.useFakeTimers()
    const first = [item('a')]
    const view = mount({ items: first, activity: AT_TOP })

    view.rerender({ items: [item('b'), ...first], activity: AT_TOP })
    expect(idsOf(view.result.current.rows)).toEqual(['b', 'a'])
    expect([...view.result.current.fresh]).toEqual(['b'])

    act(() => vi.advanceTimersByTime(SLIDE_IN_MS))
    expect(view.result.current.fresh.size).toBe(0)
  })

  it('scrolled down it holds the photos back, counts them, and a tap adopts and scrolls to the top', () => {
    const first = [item('a')]
    const view = mount({ items: first, activity: SCROLLED })

    view.rerender({ items: [item('c'), item('b'), ...first], activity: SCROLLED })
    expect(idsOf(view.result.current.rows)).toEqual(['a'])
    expect(view.result.current.incoming).toBe(2)

    act(() => view.result.current.adopt())
    expect(idsOf(view.result.current.rows)).toEqual(['c', 'b', 'a'])
    expect(view.result.current.incoming).toBe(0)
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' })
  })

  it('scrolls without animation for a guest who asked for reduced motion', () => {
    window.matchMedia = (() => ({ matches: true })) as unknown as typeof window.matchMedia
    const view = mount({ items: [item('a')], activity: SCROLLED })

    act(() => view.result.current.adopt())

    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'auto' })
  })

  it('scrolling back to the top adopts what was held', () => {
    const first = [item('a')]
    const view = mount({ items: first, activity: SCROLLED })
    view.rerender({ items: [item('b'), ...first], activity: SCROLLED })
    expect(view.result.current.incoming).toBe(1)

    view.rerender({ items: [item('b'), ...first], activity: AT_TOP })

    expect(idsOf(view.result.current.rows)).toEqual(['b', 'a'])
    expect(view.result.current.incoming).toBe(0)
  })

  it('a hidden page adopts nothing, even at the top, until it is seen again', () => {
    const first = [item('a')]
    const view = mount({ items: first, activity: AT_TOP })

    view.rerender({ items: [item('b'), ...first], activity: HIDDEN })
    expect(idsOf(view.result.current.rows)).toEqual(['a'])
    expect(view.result.current.incoming).toBe(1)

    view.rerender({ items: [item('b'), ...first], activity: AT_TOP })
    expect(idsOf(view.result.current.rows)).toEqual(['b', 'a'])
  })

  it('a removed photo is a retired row while scrolled and gone after the adoption', () => {
    const view = mount({ items: [item('b'), item('a')], activity: SCROLLED })

    view.rerender({ items: [item('a')], activity: SCROLLED })
    expect(view.result.current.rows.map((r) => [r.item.id, r.retired])).toEqual([
      ['b', true],
      ['a', false],
    ])

    act(() => view.result.current.adopt())
    expect(idsOf(view.result.current.rows)).toEqual(['a'])
  })

  it('"Actualiser" adopts the next answer whatever the scroll, and only that one', () => {
    const first = [item('a')]
    const view = mount({ items: first, activity: SCROLLED })

    act(() => view.result.current.adoptNext())
    view.rerender({ items: [item('b'), ...first], activity: SCROLLED })
    expect(idsOf(view.result.current.rows)).toEqual(['b', 'a'])

    view.rerender({ items: [item('c'), item('b'), ...first], activity: SCROLLED })
    expect(idsOf(view.result.current.rows)).toEqual(['b', 'a'])
    expect(view.result.current.incoming).toBe(1)
  })

  it('a tap whose read failed is forgotten: a later answer does not move a scrolled guest', () => {
    vi.useFakeTimers()
    try {
      const first = [item('a')]
      const view = mount({ items: first, activity: SCROLLED })

      act(() => view.result.current.adoptNext())
      // The read failed: no answer. Minutes later a signal brings one.
      act(() => {
        vi.advanceTimersByTime(ARMED_MS + 1)
      })
      view.rerender({ items: [item('b'), ...first], activity: SCROLLED })

      expect(idsOf(view.result.current.rows)).toEqual(['a'])
      expect(view.result.current.incoming).toBe(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('an evening that was held fills at the reveal with no pill', () => {
    const view = mount({ items: [], activity: SCROLLED })

    view.rerender({ items: [item('b'), item('a')], activity: SCROLLED })

    expect(idsOf(view.result.current.rows)).toEqual(['b', 'a'])
    expect(view.result.current.incoming).toBe(0)
    expect(view.result.current.fresh.size).toBe(0)
  })
})
