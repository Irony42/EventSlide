import { act, render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useFakeAnimate } from '../../testing/fakeAnimate'
import { GUEST_SHARE } from '../../lib/particles/particles'
import { AMBIENT_CAPS } from '../../lib/particles/scenes'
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

describe('GuestFx', () => {
  useFakeAnimate()

  it('draws nothing on a phone for the nine « wahou » ambiances (wall only), nor for a custom look', () => {
    for (const ambiance of [
      'eventslide',
      'guinguette',
      'riviera',
      'champs',
      'bivouac',
      'cabaret',
      'noces',
      'billetdoux',
      'sortilege',
      'custom',
      null,
      undefined,
    ] as const) {
      const { container, unmount } = render(<GuestFx ambiance={ambiance} pulse={0} />)
      expect(container.querySelector('[data-fx-layer]')).toBeNull()
      unmount()
    }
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
