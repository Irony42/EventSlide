import { act, render, waitFor } from '@testing-library/react'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { useFakeAnimate } from '../../testing/fakeAnimate'
import { FX_AMBIANCES } from '../../lib/particles/particles'
import type { FxArea } from '../../lib/particles/effects'
import { loadAmbiance, peekAmbiance } from '../../lib/particles/loadAmbiance'
import { FxLayer } from './FxLayer'
import { PHONE_RESIZE } from './fxLayerHooks'

const layerOf = (container: HTMLElement): HTMLElement | null =>
  container.querySelector('[data-fx-layer]')

// First, before any ambiance is loaded: the scenes are downloaded when the layer mounts.
describe('FxLayer before its ambiance has arrived', () => {
  useFakeAnimate()

  it('mounts an empty layer at once and draws the decor once the ambiance has been downloaded', async () => {
    expect(peekAmbiance('sortilege')).toBeUndefined()
    const { container } = render(<FxLayer ambiance="sortilege" kind="ambient" level="full" />)
    const root = layerOf(container)!
    expect(root).toHaveAttribute('data-fx-ambiance', 'sortilege')
    expect(root.children).toHaveLength(0)

    await waitFor(() => expect(root.children.length).toBeGreaterThan(0))
    expect(peekAmbiance('sortilege')).toBeDefined()
  })
})

describe('FxLayer', () => {
  const animations = useFakeAnimate()
  beforeAll(async () => {
    await Promise.all(FX_AMBIANCES.map(loadAmbiance))
  })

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

  it('asks a function area once per burst played, with the layer rectangle, and fires at what it returns', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-31T20:00:00Z'))
    const rect = new DOMRect(10, 20, 1600, 900)
    const rectSpy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect)
    const tile: FxArea = { x0: 0.1, x1: 0.3, y0: 0.2, y1: 0.5 }
    const area = vi.fn((_layer: DOMRect): FxArea => tile)
    const fire = vi.spyOn(peekAmbiance('champagne')!, 'fire')
    try {
      const { rerender } = render(
        <FxLayer ambiance="champagne" kind="burst" level="full" pulse={1} area={area} />,
      )
      expect(area).not.toHaveBeenCalled()

      rerender(<FxLayer ambiance="champagne" kind="burst" level="full" pulse={2} area={area} />)
      expect(area).toHaveBeenCalledTimes(1)
      // The very rectangle the layer measured (a DOMRect has no own fields: compare by identity).
      expect(area.mock.calls[0]![0]).toBe(rect)
      expect(fire).toHaveBeenCalledTimes(1)
      expect(fire.mock.calls[0]![0].area).toEqual(tile)

      // Gated: the burst does not play, so the wall is not asked where it would have landed.
      rerender(<FxLayer ambiance="champagne" kind="burst" level="full" pulse={3} area={area} />)
      expect(area).toHaveBeenCalledTimes(1)

      act(() => {
        vi.advanceTimersByTime(5000)
      })
      rerender(<FxLayer ambiance="champagne" kind="burst" level="full" pulse={4} area={area} />)
      expect(area).toHaveBeenCalledTimes(2)
      expect(fire).toHaveBeenCalledTimes(2)
    } finally {
      fire.mockRestore()
      rectSpy.mockRestore()
      vi.useRealTimers()
    }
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

describe('FxLayer geometry and visibility', () => {
  const animations = useFakeAnimate()
  beforeAll(async () => {
    await Promise.all(FX_AMBIANCES.map(loadAmbiance))
  })

  const observe = (): { readonly notify: () => void; readonly restore: () => void } => {
    let callback: () => void = () => undefined
    class FakeObserver {
      constructor(cb: () => void) {
        callback = cb
      }
      observe(): void {}
      disconnect(): void {}
    }
    vi.stubGlobal('ResizeObserver', FakeObserver)
    return {
      notify: () => callback(),
      restore: () => vi.unstubAllGlobals(),
    }
  }

  const sized = (size: { width: number; height: number }) => {
    const w = vi
      .spyOn(HTMLElement.prototype, 'clientWidth', 'get')
      .mockImplementation(() => size.width)
    const h = vi
      .spyOn(HTMLElement.prototype, 'clientHeight', 'get')
      .mockImplementation(() => size.height)
    return () => {
      w.mockRestore()
      h.mockRestore()
    }
  }

  it('keeps its decor on a phone while the URL bar moves the height by 7 %, and rebuilds when the width changes', () => {
    vi.useFakeTimers()
    const watcher = observe()
    const size = { width: 390, height: 780 }
    const restore = sized(size)
    try {
      const { container } = render(
        <FxLayer ambiance="minuit" kind="ambient" level="full" resize={PHONE_RESIZE} />,
      )
      const first = layerOf(container)!.firstElementChild
      size.height = 835 // +7 %: the URL bar hid
      act(() => {
        watcher.notify()
        vi.advanceTimersByTime(500)
      })
      expect(layerOf(container)!.firstElementChild).toBe(first)
      size.width = 844 // the phone turned
      act(() => {
        watcher.notify()
        vi.advanceTimersByTime(500)
      })
      expect(layerOf(container)!.firstElementChild).not.toBe(first)
    } finally {
      restore()
      watcher.restore()
      vi.useRealTimers()
    }
  })

  it('rebuilds on the wall when F11 adds a tenth of the height', () => {
    vi.useFakeTimers()
    const watcher = observe()
    const size = { width: 1920, height: 970 }
    const restore = sized(size)
    try {
      const { container } = render(<FxLayer ambiance="minuit" kind="ambient" level="full" />)
      const first = layerOf(container)!.firstElementChild
      size.height = 1080
      act(() => {
        watcher.notify()
        vi.advanceTimersByTime(500)
      })
      expect(layerOf(container)!.firstElementChild).not.toBe(first)
    } finally {
      restore()
      watcher.restore()
      vi.useRealTimers()
    }
  })

  it('builds again once its size has settled, and not for a small change', () => {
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
    let width = 1280
    const spy = vi
      .spyOn(HTMLElement.prototype, 'clientWidth', 'get')
      .mockImplementation(() => width)
    try {
      const { container } = render(<FxLayer ambiance="guinguette" kind="ambient" level="full" />)
      const first = layerOf(container)!.firstElementChild
      width = 1300
      act(() => {
        notify()
        vi.advanceTimersByTime(500)
      })
      expect(layerOf(container)!.firstElementChild).toBe(first)
      width = 1920
      act(() => {
        notify()
        vi.advanceTimersByTime(500)
      })
      expect(layerOf(container)!.firstElementChild).not.toBe(first)
    } finally {
      spy.mockRestore()
      vi.unstubAllGlobals()
      vi.useRealTimers()
    }
  })

  it('starts paused when the tab is already hidden', () => {
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    try {
      render(<FxLayer ambiance="guinguette" kind="ambient" level="full" />)
      const started = animations.started
      expect(started.length).toBeGreaterThan(0)
      started.forEach((a) => expect(a.paused).toBe(true))
    } finally {
      hidden.mockRestore()
    }
  })
})
