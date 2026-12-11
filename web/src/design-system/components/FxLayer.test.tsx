import { act, render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useFakeAnimate } from '../../testing/fakeAnimate'
import { FxLayer } from './FxLayer'

const layerOf = (container: HTMLElement): HTMLElement | null =>
  container.querySelector('[data-fx-layer]')

describe('FxLayer', () => {
  const animations = useFakeAnimate()

  it('mounts an ambient layer only when the level allows, and a still one under static', () => {
    const { container, rerender } = render(
      <FxLayer ambiance="minuit" kind="ambient" level="full" />,
    )
    const first = layerOf(container)
    expect(first).toHaveAttribute('data-fx-ambiance', 'minuit')
    expect(first).toHaveAttribute('aria-hidden', 'true')
    expect(first!.children.length).toBeGreaterThan(0)
    expect(animations.started.length).toBeGreaterThan(0)

    const before = animations.started.length
    rerender(<FxLayer ambiance="minuit" kind="ambient" level="static" />)
    expect(layerOf(container)!.children.length).toBeGreaterThan(0)
    expect(animations.started.length).toBe(before)

    rerender(<FxLayer ambiance="minuit" kind="ambient" level="off" />)
    expect(layerOf(container)).toBeNull()
  })

  it('empties its layer on unmount', () => {
    const { container, unmount } = render(
      <FxLayer ambiance="flocons" kind="ambient" level="full" />,
    )
    const root = layerOf(container)!
    unmount()

    expect(root.children).toHaveLength(0)
  })

  it('mounts no burst layer under reduced motion or the cut rung', () => {
    const { container } = render(
      <FxLayer ambiance="minuit" kind="burst" level="static" pulse={0} />,
    )

    expect(layerOf(container)).toBeNull()
  })

  it('plays a burst when the pulse goes up, not at mount, and at most once per gap', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-31T20:00:00Z'))
    const { container, rerender } = render(
      <FxLayer ambiance="champagne" kind="burst" level="full" pulse={3} minGapMs={4000} />,
    )
    const root = layerOf(container)!
    expect(root.dataset['fxBursts']).toBeUndefined()

    rerender(<FxLayer ambiance="champagne" kind="burst" level="full" pulse={4} minGapMs={4000} />)
    expect(root.dataset['fxBursts']).toBe('1')
    expect(root.children.length).toBeGreaterThan(0)

    // Many photographs land: pulses go up, the gate holds.
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    rerender(<FxLayer ambiance="champagne" kind="burst" level="full" pulse={9} minGapMs={4000} />)
    expect(root.dataset['fxBursts']).toBe('1')

    act(() => {
      vi.advanceTimersByTime(4000)
    })
    rerender(<FxLayer ambiance="champagne" kind="burst" level="full" pulse={10} minGapMs={4000} />)
    expect(root.dataset['fxBursts']).toBe('2')
  })

  it('pauses the live animations while the tab is hidden and resumes after', () => {
    render(<FxLayer ambiance="flocons" kind="ambient" level="full" />)
    const hidden = vi.spyOn(document, 'hidden', 'get')

    hidden.mockReturnValue(true)
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(animations.started.every((a) => a.paused)).toBe(true)

    hidden.mockReturnValue(false)
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(animations.started.every((a) => !a.paused)).toBe(true)
    hidden.mockRestore()
  })
})
