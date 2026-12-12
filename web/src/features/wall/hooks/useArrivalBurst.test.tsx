import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { aWallItem, aWallResponse } from '../../../testing/renderWithProviders'
import { useArrivalBurst } from './useArrivalBurst'

const read = (ids: readonly string[], total: number, extra = {}) =>
  aWallResponse({ items: ids.map((id) => aWallItem({ id })), souvenirCount: total, ...extra })

describe('useArrivalBurst', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('stays silent at the first read, then pulses when a read brings a new photograph', () => {
    const { result } = renderHook(() => useArrivalBurst())

    act(() => result.current.observe(read(['a'], 1)))
    expect(result.current.pulse).toBe(0)
    act(() => result.current.observe(read(['a'], 1)))
    expect(result.current.pulse).toBe(0)
    act(() => result.current.observe(read(['b', 'a'], 2)))
    expect(result.current.pulse).toBe(1)
  })

  it('names the photograph that just arrived, wherever the read puts it, for the burst to aim at', () => {
    const { result } = renderHook(() => useArrivalBurst())

    expect(result.current.newestId()).toBeNull()
    act(() => result.current.observe(read(['a', 'b'], 2)))
    // The first read is what was already there: nothing arrived.
    expect(result.current.newestId()).toBeNull()
    act(() => result.current.observe(read(['a', 'c', 'b'], 3)))
    expect(result.current.newestId()).toBe('c')
    // A read that brings nothing keeps the last arrival in sight.
    act(() => result.current.observe(read(['a', 'c', 'b'], 3)))
    expect(result.current.newestId()).toBe('c')
  })

  it('does not need the host’s new-photo switch', () => {
    const { result } = renderHook(() => useArrivalBurst())

    act(() => result.current.observe(read(['a'], 1, { newPhotoSignal: false })))
    act(() => result.current.observe(read(['b', 'a'], 2, { newPhotoSignal: false })))
    expect(result.current.pulse).toBe(1)
  })

  it('still pulses when the server sends no total, which it does when no host switch needs one', () => {
    const { result } = renderHook(() => useArrivalBurst())
    const bare = (ids: readonly string[]) =>
      aWallResponse({ items: ids.map((id) => aWallItem({ id })), souvenirCount: null })

    act(() => result.current.observe(bare(['a'])))
    act(() => result.current.observe(bare(['b', 'a'])))
    expect(result.current.pulse).toBe(1)
  })

  it('still pulses once the 200-photograph window is full: one leaves, one enters, no total', () => {
    const { result } = renderHook(() => useArrivalBurst())
    const window = (first: number) =>
      aWallResponse({
        items: Array.from({ length: 200 }, (_, i) => aWallItem({ id: `p${first + i}` })),
        souvenirCount: null,
      })

    act(() => result.current.observe(window(0)))
    act(() => result.current.observe(window(1)))
    expect(result.current.pulse).toBe(1)
    act(() => result.current.observe(window(1)))
    expect(result.current.pulse).toBe(1)
  })

  it('counts nothing a total does not confirm', () => {
    const { result } = renderHook(() => useArrivalBurst())

    act(() => result.current.observe(read(['a'], 5)))
    act(() => result.current.observe(read(['b'], 4)))
    expect(result.current.pulse).toBe(0)
  })

  it('holds the arrivals during a challenge and plays them together afterwards', () => {
    const { result } = renderHook(() => useArrivalBurst())
    act(() => result.current.observe(read(['a'], 1)))

    act(() => result.current.hold(true))
    act(() => result.current.observe(read(['b', 'a'], 2)))
    act(() => result.current.observe(read(['c', 'b', 'a'], 3)))
    expect(result.current.pulse).toBe(0)

    act(() => result.current.hold(false))
    expect(result.current.pulse).toBe(1)
    act(() => result.current.hold(false))
    expect(result.current.pulse).toBe(1)
  })

  it('stays silent while the evening waits for its reveal', () => {
    const { result } = renderHook(() => useArrivalBurst())
    const sealed = {
      reveal: {
        enabled: true,
        revealed: false,
        atMs: 60_000,
        serverNowMs: 0,
        film: false,
        readyCount: 4,
      },
    }

    act(() => result.current.observe(read(['a'], 1, sealed)))
    act(() => result.current.observe(read(['b', 'a'], 2, sealed)))
    expect(result.current.pulse).toBe(0)
  })
})
