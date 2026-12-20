import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { keyboardInset, useKeyboardInset } from './useKeyboardInset'

describe('keyboardInset', () => {
  it('is what the keyboard covers of the layout viewport', () => {
    expect(keyboardInset(844, { height: 520, offsetTop: 0 })).toBe(324)
  })
  it('counts the scroll of the visual viewport', () => {
    expect(keyboardInset(844, { height: 500, offsetTop: 100 })).toBe(244)
  })
  it('is zero under a pinch zoom: the visual viewport shrinks with no keyboard', () => {
    expect(keyboardInset(844, { height: 400, offsetTop: 0, scale: 2 })).toBe(0)
  })
  it('is zero without a keyboard, never negative', () => {
    expect(keyboardInset(844, { height: 844, offsetTop: 0 })).toBe(0)
    expect(keyboardInset(800, { height: 844, offsetTop: 0 })).toBe(0)
  })
})

describe('useKeyboardInset', () => {
  const fake = (): { vv: EventTarget & { height: number; offsetTop: number; scale: number } } => {
    const vv = Object.assign(new EventTarget(), { height: 844, offsetTop: 0, scale: 1 })
    Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true })
    return { vv }
  }
  const root = document.documentElement

  it('writes the covered height and the visible height, follows resizes, and cleans up', () => {
    const { vv } = fake()
    Object.defineProperty(root, 'clientHeight', { value: 844, configurable: true })
    const { rerender, unmount } = renderHook(({ on }) => useKeyboardInset(on), {
      initialProps: { on: true },
    })
    expect(root.style.getPropertyValue('--book-kb')).toBe('0px')
    vv.height = 500
    vv.dispatchEvent(new Event('resize'))
    expect(root.style.getPropertyValue('--book-kb')).toBe('344px')
    expect(root.style.getPropertyValue('--book-vv')).toBe('500px')
    rerender({ on: false })
    expect(root.style.getPropertyValue('--book-kb')).toBe('')
    rerender({ on: true })
    unmount()
    expect(root.style.getPropertyValue('--book-vv')).toBe('')
  })

  it('does nothing without a visual viewport', () => {
    Object.defineProperty(window, 'visualViewport', { value: undefined, configurable: true })
    renderHook(() => useKeyboardInset(true))
    expect(root.style.getPropertyValue('--book-kb')).toBe('')
  })
})
