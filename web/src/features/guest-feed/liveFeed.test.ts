import { describe, expect, it } from 'vitest'
import { reconcileFeed, WALL_WINDOW_SIZE, type FeedRow } from './liveFeed'
import { aWallItem } from '../../testing/renderWithProviders'

const item = (id: string, caption: string | null = null) => aWallItem({ id, caption })
const row = (id: string, retired = false, caption: string | null = null): FeedRow => ({
  item: item(id, caption),
  retired,
})
const ids = (rows: readonly FeedRow[]): string[] => rows.map((r) => r.item.id)

describe('reconcileFeed', () => {
  it('a photograph that slid out of a full window is not retired, one removed above it is', () => {
    // 200 photographs, newest first: p199 ... p0 is cut to p200 ... p1 by a new approval.
    const fresh = Array.from({ length: WALL_WINDOW_SIZE }, (_, i) =>
      item(`p${WALL_WINDOW_SIZE - i}`),
    )
    const shown = ['p150', 'p100', 'p2', 'p1', 'p0'].map((id) => row(id))

    const out = reconcileFeed({ shown, fresh, follow: false })

    expect(out.rows.map((r) => [r.item.id, r.retired])).toEqual([
      ['p150', false],
      ['p100', false],
      ['p2', false],
      ['p1', false],
      ['p0', false],
    ])

    // The host removed p100 meanwhile: it is above the tail, so it is a removal.
    const without = [item('p201'), ...fresh.filter((i) => i.id !== 'p100')]
    const removed = reconcileFeed({ shown, fresh: without, follow: false })
    expect(removed.rows.map((r) => r.retired)).toEqual([false, true, false, false, false])
  })

  it('a short answer retires every photograph it no longer holds, tail included', () => {
    const out = reconcileFeed({
      shown: [row('b'), row('a')],
      fresh: [item('b')],
      follow: false,
    })
    expect(out.rows.map((r) => r.retired)).toEqual([false, true])
  })

  it('at the top new photos are adopted', () => {
    const out = reconcileFeed({
      shown: [row('b'), row('a')],
      fresh: [item('c'), item('b'), item('a')],
      follow: true,
    })

    expect(ids(out.rows)).toEqual(['c', 'b', 'a'])
    expect(out.incoming).toBe(0)
  })

  it('scrolled down new photos are not adopted and counted', () => {
    const out = reconcileFeed({
      shown: [row('b'), row('a')],
      fresh: [item('c'), item('b'), item('a')],
      follow: false,
    })

    expect(ids(out.rows)).toEqual(['b', 'a'])
    expect(out.incoming).toBe(1)
  })

  it('the count comes from fresh ids, not from the number of frames', () => {
    // The same two new photographs arrive over three answers (three frames): still two.
    let shown: readonly FeedRow[] = [row('a')]
    let incoming = 0
    for (const fresh of [
      [item('b'), item('a')],
      [item('c'), item('b'), item('a')],
      [item('c'), item('b'), item('a')],
    ]) {
      const out = reconcileFeed({ shown, fresh, follow: false })
      shown = out.rows
      incoming = out.incoming
    }

    expect(incoming).toBe(2)
  })

  it('a photo that is in the answer twice over is not counted twice as it arrives and leaves', () => {
    const out = reconcileFeed({
      shown: [row('a')],
      fresh: [item('b'), item('a')],
      follow: false,
    })
    expect(out.incoming).toBe(1)
    const again = reconcileFeed({ shown: out.rows, fresh: [item('a')], follow: false })
    expect(again.incoming).toBe(0)
  })

  it('counts an arrival and a removal of one answer separately', () => {
    const out = reconcileFeed({
      shown: [row('b'), row('a')],
      fresh: [item('c'), item('a')],
      follow: false,
    })

    expect(out.incoming).toBe(1)
    expect(out.rows.map((r) => [r.item.id, r.retired])).toEqual([
      ['b', true],
      ['a', false],
    ])
  })

  it('a removed photo becomes a retired row when scrolled and is dropped at the top', () => {
    const scrolled = reconcileFeed({
      shown: [row('b'), row('a')],
      fresh: [item('a')],
      follow: false,
    })
    expect(scrolled.rows.map((r) => [r.item.id, r.retired])).toEqual([
      ['b', true],
      ['a', false],
    ])

    const atTop = reconcileFeed({ shown: scrolled.rows, fresh: [item('a')], follow: true })
    expect(ids(atTop.rows)).toEqual(['a'])
  })

  it('an empty feed adopts everything with no pill (the reveal)', () => {
    const out = reconcileFeed({
      shown: [],
      fresh: [item('c'), item('b'), item('a')],
      follow: false,
    })

    expect(ids(out.rows)).toEqual(['c', 'b', 'a'])
    expect(out.incoming).toBe(0)
  })

  it('adopt drops retired rows', () => {
    const out = reconcileFeed({
      shown: [row('x', true), row('a')],
      fresh: [item('a')],
      follow: true,
    })

    expect(out.rows.every((r) => !r.retired)).toBe(true)
    expect(ids(out.rows)).toEqual(['a'])
  })

  it('caption changes of kept rows wait for adoption', () => {
    const held = reconcileFeed({
      shown: [row('a', false, 'avant')],
      fresh: [item('a', 'après')],
      follow: false,
    })
    expect(held.rows[0]?.item.caption).toBe('avant')

    const adoptedOut = reconcileFeed({
      shown: held.rows,
      fresh: [item('a', 'après')],
      follow: true,
    })
    expect(adoptedOut.rows[0]?.item.caption).toBe('après')
  })

  it('keeps the order the guest is looking at, whatever the order of the answer', () => {
    const out = reconcileFeed({
      shown: [row('b'), row('a')],
      fresh: [item('a'), item('b')],
      follow: false,
    })

    expect(ids(out.rows)).toEqual(['b', 'a'])
  })
})
