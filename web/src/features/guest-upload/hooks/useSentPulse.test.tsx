import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useSentPulse } from './useSentPulse'
import type { UploadItemState } from './useUploadQueue'

type Row = { id: string; state: UploadItemState }

describe('useSentPulse', () => {
  const rows = (...pairs: [string, UploadItemState][]): Row[] =>
    pairs.map(([id, state]) => ({ id, state }))

  it('counts a photograph once, when it arrives', () => {
    const { result, rerender } = renderHook(({ items }) => useSentPulse(items), {
      initialProps: { items: rows(['a', 'uploading']) },
    })
    expect(result.current).toBe(0)
    rerender({ items: rows(['a', 'done']) })
    expect(result.current).toBe(1)
    rerender({ items: rows(['a', 'done']) })
    expect(result.current).toBe(1)
  })

  it('does not go down when the guest clears the list, nor up for a duplicate or a held photo', () => {
    const { result, rerender } = renderHook(({ items }) => useSentPulse(items), {
      initialProps: { items: rows(['a', 'done'], ['b', 'done']) },
    })
    expect(result.current).toBe(2)
    rerender({ items: [] })
    expect(result.current).toBe(2)
    rerender({ items: rows(['c', 'duplicate'], ['d', 'queued'], ['e', 'failed']) })
    expect(result.current).toBe(2)
    rerender({ items: rows(['f', 'done']) })
    expect(result.current).toBe(3)
  })
})
