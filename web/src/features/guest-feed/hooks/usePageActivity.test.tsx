import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { AT_TOP_PX, usePageActivity } from './usePageActivity'

const setScroll = (y: number): void => {
  Object.defineProperty(window, 'scrollY', { value: y, configurable: true })
  window.dispatchEvent(new Event('scroll'))
}
const setVisibility = (state: 'visible' | 'hidden'): void => {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
}

afterEach(() => {
  setScroll(0)
  setVisibility('visible')
  vi.restoreAllMocks()
})

describe('usePageActivity', () => {
  it('starts visible and at the top', () => {
    expect(renderHook(() => usePageActivity()).result.current).toEqual({
      visible: true,
      atTop: true,
    })
  })

  it('leaves the top only past the threshold', () => {
    const view = renderHook(() => usePageActivity())

    act(() => setScroll(AT_TOP_PX))
    expect(view.result.current.atTop).toBe(true)
    act(() => setScroll(AT_TOP_PX + 1))
    expect(view.result.current.atTop).toBe(false)
    act(() => setScroll(0))
    expect(view.result.current.atTop).toBe(true)
  })

  it('a guest reading the first card is not at the top: nothing may be inserted above it', () => {
    const view = renderHook(() => usePageActivity())

    act(() => setScroll(40))

    expect(view.result.current.atTop).toBe(false)
  })

  it('follows the visibility of the tab', () => {
    const view = renderHook(() => usePageActivity())

    act(() => setVisibility('hidden'))
    expect(view.result.current.visible).toBe(false)
    act(() => setVisibility('visible'))
    expect(view.result.current.visible).toBe(true)
  })

  it('renders only when a boolean flips, and listens to scroll passively', () => {
    const add = vi.spyOn(window, 'addEventListener')
    let renders = 0
    const view = renderHook(() => {
      renders += 1
      return usePageActivity()
    })
    const after = renders

    act(() => setScroll(2))
    act(() => setScroll(5))
    act(() => setScroll(AT_TOP_PX))
    expect(renders).toBe(after)

    expect(add).toHaveBeenCalledWith('scroll', expect.any(Function), { passive: true })
    view.unmount()
  })

  it('stops listening when unmounted', () => {
    const remove = vi.spyOn(window, 'removeEventListener')
    renderHook(() => usePageActivity()).unmount()

    expect(remove).toHaveBeenCalledWith('scroll', expect.any(Function))
  })
})
