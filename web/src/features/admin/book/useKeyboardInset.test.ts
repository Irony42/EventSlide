import { describe, expect, it } from 'vitest'
import { keyboardInset } from './useKeyboardInset'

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
