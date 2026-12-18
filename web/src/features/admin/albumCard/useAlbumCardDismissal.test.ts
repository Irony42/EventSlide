import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { laterKey, neverKey, useAlbumCardDismissal } from './useAlbumCardDismissal'

beforeEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
})
afterEach(() => vi.restoreAllMocks())

describe('useAlbumCardDismissal', () => {
  it('keeps Plus tard for the tab only', () => {
    const first = renderHook(() => useAlbumCardDismissal('evt-1'))
    act(() => first.result.current.dismissLater())

    expect(first.result.current.later).toBe(true)
    expect(window.sessionStorage.getItem(laterKey('evt-1'))).toBe('1')
    expect(window.localStorage.getItem(laterKey('evt-1'))).toBeNull()

    // Another tab session: nothing in sessionStorage.
    window.sessionStorage.clear()
    const nextVisit = renderHook(() => useAlbumCardDismissal('evt-1'))
    expect(nextVisit.result.current.later).toBe(false)
  })

  it('keeps Plus tard per event id: saying later on one evening does not hide another', () => {
    const first = renderHook(() => useAlbumCardDismissal('evt-1'))
    act(() => first.result.current.dismissLater())

    const otherEvent = renderHook(() => useAlbumCardDismissal('evt-2'))

    expect(window.sessionStorage.getItem(laterKey('evt-2'))).toBeNull()
    expect(otherEvent.result.current.later).toBe(false)
  })

  it('keeps Non merci across reloads, per event id', () => {
    const first = renderHook(() => useAlbumCardDismissal('evt-1'))
    act(() => first.result.current.dismissForGood())

    const reloaded = renderHook(() => useAlbumCardDismissal('evt-1'))
    const otherEvent = renderHook(() => useAlbumCardDismissal('evt-2'))

    expect(window.localStorage.getItem(neverKey('evt-1'))).toBe('1')
    expect(reloaded.result.current.never).toBe(true)
    expect(otherEvent.result.current.never).toBe(false)
  })

  it('follows the event it is given', () => {
    window.localStorage.setItem(neverKey('evt-1'), '1')
    const hook = renderHook(({ id }) => useAlbumCardDismissal(id), {
      initialProps: { id: 'evt-1' },
    })
    expect(hook.result.current.never).toBe(true)

    hook.rerender({ id: 'evt-2' })

    expect(hook.result.current.never).toBe(false)
  })

  it('survives a storage that throws (locked-down browser) by showing the card', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied')
    })

    const hook = renderHook(() => useAlbumCardDismissal('evt-1'))
    expect(hook.result.current).toMatchObject({ later: false, never: false })

    // The choice still holds for as long as the page is open.
    act(() => hook.result.current.dismissForGood())
    expect(hook.result.current.never).toBe(true)
  })
})
