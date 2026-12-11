import { act, render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useFakeAnimate } from '../../testing/fakeAnimate'
import { GUEST_SHARE } from '../../lib/particles/particles'
import { AMBIENT_CAPS } from '../../lib/particles/scenes'
import { GUEST_AMBIENT_CAPS, GUEST_BURST_CAPS } from '../../lib/particles/guest'
import { GuestFx } from './GuestFx'
import css from './GuestFx.module.css?raw'
import tokens from '../tokens.css?raw'

const reduce = (matches: boolean) =>
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches: query.includes('prefers-reduced-motion') ? matches : false,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  )

const ambient = (c: HTMLElement) => c.querySelector<HTMLElement>('[data-fx-layer="ambient"]')
const burst = (c: HTMLElement) => c.querySelector<HTMLElement>('[data-fx-layer="burst"]')

const NINE = [
  'eventslide',
  'guinguette',
  'riviera',
  'champs',
  'bivouac',
  'cabaret',
  'noces',
  'billetdoux',
  'sortilege',
] as const

describe('GuestFx', () => {
  const animations = useFakeAnimate()
  const started = (): readonly unknown[] => animations.started

  it('keeps its decor while a phone URL bar changes the height, and rebuilds when the width changes', () => {
    reduce(false)
    vi.useFakeTimers()
    let notify: () => void = () => undefined
    class FakeObserver {
      constructor(cb: () => void) {
        notify = cb
      }
      observe(): void {}
      disconnect(): void {}
    }
    vi.stubGlobal('ResizeObserver', FakeObserver)
    let width = 390
    let height = 780
    const w = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width)
    const h = vi
      .spyOn(HTMLElement.prototype, 'clientHeight', 'get')
      .mockImplementation(() => height)
    try {
      const { container } = render(<GuestFx ambiance="guinguette" />)
      const first = ambient(container)!.firstElementChild
      height = 844
      act(() => {
        notify()
        vi.advanceTimersByTime(500)
      })
      expect(ambient(container)!.firstElementChild).toBe(first)
      width = 768
      act(() => {
        notify()
        vi.advanceTimersByTime(500)
      })
      expect(ambient(container)!.firstElementChild).not.toBe(first)
    } finally {
      w.mockRestore()
      h.mockRestore()
      vi.unstubAllGlobals()
      vi.useRealTimers()
    }
  })

  it('draws nothing on a phone for a custom look, or for no ambiance', () => {
    for (const ambiance of ['custom', null, undefined] as const) {
      const { container, unmount } = render(<GuestFx ambiance={ambiance} pulse={0} />)
      expect(container.querySelector('[data-fx-layer]')).toBeNull()
      unmount()
    }
  })

  it.each(NINE)('wears %s with its own phone decor, within the phone caps', (ambiance) => {
    reduce(false)
    const { container } = render(<GuestFx ambiance={ambiance} />)
    const layer = ambient(container)!
    expect(layer).toHaveAttribute('data-fx-ambiance', ambiance)
    expect(layer).toHaveAttribute('data-fx-level', 'full')
    expect(layer).toHaveAttribute('data-fx-surface', 'phone')
    const phone = Object.values(GUEST_AMBIENT_CAPS[ambiance]).reduce((a, b) => a + b, 0)
    const wall = Object.values(AMBIENT_CAPS[ambiance]).reduce((a, b) => a + b, 0)
    // The sea and the grass strips are not particles: they sit in the layer beside the pools.
    expect(layer.children.length).toBeGreaterThan(0)
    expect(layer.children.length).toBeLessThanOrEqual(phone + 1)
    expect(phone).toBeLessThan(wall)
    expect(burst(container)).toBeNull()
  })

  it.each(NINE)(
    'plays the send burst of %s when the pulse goes up, not when it mounts',
    (ambiance) => {
      reduce(false)
      vi.useFakeTimers()
      vi.setSystemTime(new Date('2026-07-01T20:00:00Z'))
      const { container, rerender } = render(<GuestFx ambiance={ambiance} pulse={2} />)
      const layer = burst(container)!
      expect(layer.dataset['fxBursts']).toBeUndefined()
      expect(layer.children.length).toBe(0)

      rerender(<GuestFx ambiance={ambiance} pulse={3} />)
      expect(layer.dataset['fxBursts']).toBe('1')
      expect(layer.children.length).toBeGreaterThan(0)
      expect(layer.children.length).toBeLessThanOrEqual(GUEST_BURST_CAPS[ambiance])

      // A second photograph right behind the first is the same celebration (the throttle).
      rerender(<GuestFx ambiance={ambiance} pulse={4} />)
      expect(layer.dataset['fxBursts']).toBe('1')
      act(() => {
        vi.useRealTimers()
      })
    },
  )

  it.each(NINE)(
    'moves nothing for %s under reduced motion: a still decor and no burst layer',
    (ambiance) => {
      reduce(true)
      const animations = started()
      const { container } = render(<GuestFx ambiance={ambiance} pulse={1} />)
      expect(ambient(container)).toHaveAttribute('data-fx-level', 'static')
      expect(ambient(container)!.children.length).toBeGreaterThan(0)
      expect(burst(container)).toBeNull()
      expect(animations.length).toBe(0)
    },
  )

  it('pauses the phone decor while the tab is hidden and resumes it', () => {
    reduce(false)
    const { container } = render(<GuestFx ambiance="bivouac" />)
    const layer = ambient(container)!
    expect(layer.children.length).toBeGreaterThan(0)
    const hide = (hidden: boolean): void => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
      document.dispatchEvent(new Event('visibilitychange'))
    }
    hide(true)
    expect(animations.started.every((a) => a.paused)).toBe(true)
    hide(false)
    expect(animations.started.every((a) => !a.paused)).toBe(true)
  })

  it.each(['minuit', 'champagne', 'veillee', 'flocons'] as const)(
    'wears %s with a light ambient layer, at a third of the wall',
    (ambiance) => {
      reduce(false)
      const { container } = render(<GuestFx ambiance={ambiance} />)
      const layer = ambient(container)!
      expect(layer).toHaveAttribute('data-fx-ambiance', ambiance)
      expect(layer).toHaveAttribute('data-fx-level', 'full')
      const wall = Object.values(AMBIENT_CAPS[ambiance]).reduce((a, b) => a + b, 0)
      expect(layer.children.length).toBeGreaterThan(0)
      expect(layer.children.length).toBeLessThanOrEqual(Math.ceil(wall * GUEST_SHARE) + 4)
      // No pulse given: the welcome has no burst layer.
      expect(burst(container)).toBeNull()
    },
  )

  it('plays a small burst when the pulse goes up, not when it mounts', () => {
    reduce(false)
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-31T20:00:00Z'))
    const { container, rerender } = render(<GuestFx ambiance="champagne" pulse={2} />)
    const layer = burst(container)!
    expect(layer.dataset['fxBursts']).toBeUndefined()

    rerender(<GuestFx ambiance="champagne" pulse={3} />)
    expect(layer.dataset['fxBursts']).toBe('1')
    expect(layer.children.length).toBeGreaterThan(0)
    act(() => {
      vi.useRealTimers()
    })
  })

  it('moves nothing under reduced motion: a still decor and no burst layer', () => {
    reduce(true)
    const { container } = render(<GuestFx ambiance="minuit" pulse={1} />)

    expect(ambient(container)).toHaveAttribute('data-fx-level', 'static')
    expect(burst(container)).toBeNull()
  })
})

describe('GuestFx stacking', () => {
  it('puts the ambient layer under the content and the burst under the tab bar and dialogs', () => {
    const rung = (name: string) =>
      Number(new RegExp(String.raw`${name}:\s*(\d+)\s*;`).exec(tokens)?.[1])
    expect(/\.back\s*\{[^}]*z-index:\s*-1;/.test(css)).toBe(true)
    expect(/\.front\s*\{[^}]*z-index:\s*var\(--z-nav\);/.test(css)).toBe(true)
    expect(rung('--z-nav')).toBeLessThan(rung('--z-dialog'))
    expect(css).toMatch(/pointer-events:\s*none/)
  })
})
