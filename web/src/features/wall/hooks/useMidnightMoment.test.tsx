import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useMidnightMoment } from './useMidnightMoment'

const input = (over = {}) => ({
  kind: 'newYear' as const,
  now: () => Date.now(),
  enabled: true,
  rehearse: false,
  ...over,
})

describe('useMidnightMoment', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('counts down from 23:59:50, wishes at midnight and leaves after 20 s, on one re-armed timer', () => {
    vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 48))
    const { result } = renderHook(() => useMidnightMoment(input()))
    expect(result.current).toBeNull()

    act(() => vi.advanceTimersByTime(2000))
    expect(result.current).toMatchObject({ step: 'countdown', digit: 10 })
    act(() => vi.advanceTimersByTime(9000))
    expect(result.current).toMatchObject({ step: 'countdown', digit: 1 })
    act(() => vi.advanceTimersByTime(1000))
    expect(result.current).toMatchObject({ step: 'greeting', year: 2027 })
    act(() => vi.advanceTimersByTime(19_999))
    expect(result.current).toMatchObject({ step: 'greeting' })
    act(() => vi.advanceTimersByTime(1))
    expect(result.current).toBeNull()
  })

  it('joins mid-way when the wall loads inside the window, and not after it', () => {
    vi.setSystemTime(new Date(2027, 0, 1, 0, 0, 12))
    const inside = renderHook(() => useMidnightMoment(input()))
    expect(inside.result.current).toMatchObject({ step: 'greeting', sinceGreetingMs: 12_000 })
    inside.unmount()

    vi.setSystemTime(new Date(2027, 0, 1, 0, 0, 21))
    const after = renderHook(() => useMidnightMoment(input()))
    expect(after.result.current).toBeNull()
  })

  it('plays nothing when disabled (frozen or paused) or for an ambiance without a moment', () => {
    vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 55))
    expect(renderHook(() => useMidnightMoment(input({ enabled: false }))).result.current).toBeNull()
    expect(renderHook(() => useMidnightMoment(input({ kind: null }))).result.current).toBeNull()
    expect(renderHook(() => useMidnightMoment(input())).result.current).not.toBeNull()
  })

  it('rehearses at once on any date, once, and wishes the next year', () => {
    vi.setSystemTime(new Date(2026, 5, 15, 12, 0, 0))
    const { result } = renderHook(() => useMidnightMoment(input({ rehearse: true })))
    expect(result.current).toMatchObject({ step: 'countdown', digit: 10 })
    act(() => vi.advanceTimersByTime(10_000))
    expect(result.current).toMatchObject({ step: 'greeting', year: 2027 })
    act(() => vi.advanceTimersByTime(20_000))
    expect(result.current).toBeNull()
    act(() => vi.advanceTimersByTime(60_000))
    expect(result.current).toBeNull()
  })

  it('does not rehearse while disabled', () => {
    vi.setSystemTime(new Date(2026, 5, 15, 12, 0, 0))
    const { result } = renderHook(() =>
      useMidnightMoment(input({ rehearse: true, enabled: false })),
    )
    expect(result.current).toBeNull()
  })
})
