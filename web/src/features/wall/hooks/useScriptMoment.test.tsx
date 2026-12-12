import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useScriptMoment, type ScriptMomentInput } from './useScriptMoment'

const input = (over: Partial<ScriptMomentInput> = {}): ScriptMomentInput => ({
  ambiance: 'noces',
  now: () => Date.now(),
  remoteMoment: null,
  byDate: true,
  fromHost: true,
  rehearse: false,
  ...over,
})
const playing = (ahead = 10_000) => ({
  kind: 'maries',
  startedAt: new Date(Date.now() - 2_000).toISOString(),
  until: new Date(Date.now() + ahead).toISOString(),
})

describe('useScriptMoment', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('plays the host’s moment from the remote and ends it at its deadline, on one timer', () => {
    vi.setSystemTime(new Date(2026, 5, 1, 21, 0, 0))
    const remoteMoment = playing()
    const { result } = renderHook(() => useScriptMoment(input({ remoteMoment })))
    expect(result.current).toMatchObject({ kind: 'maries', lengthMs: 12_000 })
    act(() => vi.advanceTimersByTime(9_999))
    expect(result.current).not.toBeNull()
    act(() => vi.advanceTimersByTime(1))
    expect(result.current).toBeNull()
  })

  it('plays no host moment when the setting is off or the wall is frozen (fromHost false)', () => {
    vi.setSystemTime(new Date(2026, 5, 1, 21, 0, 0))
    const { result } = renderHook(() =>
      useScriptMoment(input({ remoteMoment: playing(), fromHost: false })),
    )
    expect(result.current).toBeNull()
  })

  it('plays a host moment on a paused wall: the date flag does not gate it', () => {
    vi.setSystemTime(new Date(2026, 5, 1, 21, 0, 0))
    const { result } = renderHook(() =>
      useScriptMoment(input({ remoteMoment: playing(), byDate: false })),
    )
    expect(result.current).not.toBeNull()
  })

  it('plays Halloween at midnight on 31/10, and only when allowed by date', () => {
    vi.setSystemTime(new Date(2026, 9, 31, 23, 59, 58))
    const on = renderHook(() => useScriptMoment(input({ ambiance: 'sortilege' })))
    expect(on.result.current).toMatchObject({ kind: 'halloween', lengthMs: 16_500 })
    const off = renderHook(() => useScriptMoment(input({ ambiance: 'sortilege', byDate: false })))
    expect(off.result.current).toBeNull()
  })

  it('opens by itself when its window starts', () => {
    vi.setSystemTime(new Date(2026, 9, 31, 23, 59, 50))
    const { result } = renderHook(() => useScriptMoment(input({ ambiance: 'sortilege' })))
    expect(result.current).toBeNull()
    act(() => vi.advanceTimersByTime(6_500))
    expect(result.current?.kind).toBe('halloween')
  })

  it('rehearses once, now, on any date and with the switches off, then stops', () => {
    vi.setSystemTime(new Date(2026, 5, 1, 12, 0, 0))
    const { result } = renderHook(() =>
      useScriptMoment(input({ rehearse: true, byDate: false, fromHost: false })),
    )
    expect(result.current).toMatchObject({ kind: 'maries', lengthMs: 18_000 })
    act(() => vi.advanceTimersByTime(18_000))
    expect(result.current).toBeNull()
  })

  it('has nothing to play for an ambiance without a script moment (and none of the midnight two)', () => {
    vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 58))
    for (const ambiance of ['eventslide', 'champs', 'minuit', null]) {
      const { result } = renderHook(() => useScriptMoment(input({ ambiance, rehearse: true })))
      expect(result.current).toBeNull()
    }
  })
})
