import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { useBackHold } from './useBackHold'

/**
 * The spare history entry must not move the page: taking it off would otherwise make the browser
 * restore the scroll position saved when it was pushed (spec 55, 3.7).
 */
describe('useBackHold and the scroll position', () => {
  beforeEach(() => {
    window.history.replaceState(null, '')
    window.history.scrollRestoration = 'auto'
  })

  const hold = () =>
    renderHook(({ when }) => useBackHold(when, () => undefined), {
      initialProps: { when: false },
    })

  it('leaves the restoring of the scroll to the browser while nothing is held', () => {
    hold()

    expect(window.history.scrollRestoration).toBe('auto')
  })

  it('switches it off while the spare entry exists, and puts it back once it is off', async () => {
    const { rerender } = hold()

    rerender({ when: true })
    expect(window.history.scrollRestoration).toBe('manual')

    rerender({ when: false })
    await waitFor(() => expect(window.history.scrollRestoration).toBe('auto'))
    expect(window.history.state).toBeNull()
  })

  it('keeps it off across the person’s own Back, and still puts it back afterwards', async () => {
    const { rerender } = hold()
    rerender({ when: true })

    // The hold's own listener comes first, and puts the mode back one turn after the event: that turn is run.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    onTestFinished(() => void vi.useRealTimers())
    await new Promise<void>((resolve) => {
      window.addEventListener('popstate', () => resolve(), { once: true })
      window.history.back()
    })
    await vi.advanceTimersByTimeAsync(0)
    vi.useRealTimers()
    expect(window.history.scrollRestoration).toBe('manual')

    rerender({ when: false })
    await waitFor(() => expect(window.history.scrollRestoration).toBe('auto'))
  })
})

/**
 * The hold on the browser's Back button, let go and taken again before the browser has moved: a sheet is put away and
 * the next one opened at once. `history.back()` answers later, so here it is held until the test lets it through.
 */

const SPARE = 'eventslideLeaveGuard'

const onSpare = (): boolean => {
  const state = window.history.state as Record<string, unknown> | null
  return state !== null && SPARE in state
}

/** One turn of the timers the hold defers its bookkeeping to. */
const turn = () => act(() => new Promise<void>((done) => setTimeout(done, 0)))

/** The browser really goes back: resolves once the page has been told. */
const goBack = (back: () => void) =>
  act(async () => {
    await new Promise<void>((done) => {
      window.addEventListener('popstate', () => setTimeout(done, 0), { once: true })
      back()
    })
  })

describe('useBackHold, let go then taken again before the browser has moved', () => {
  const realBack = window.history.back.bind(window.history)

  beforeEach(() => {
    window.history.pushState({}, '', '/livre')
    vi.spyOn(window.history, 'back').mockImplementation(() => undefined)
  })

  afterEach(async () => {
    // A test that failed with its own clock installed: `turn` would wait on it for ever.
    vi.useRealTimers()
    // What the test let go asks for its move first; the browser's answer never comes, so the hold gives up on it.
    await turn()
    vi.restoreAllMocks()
    if (onSpare()) await goBack(realBack)
  })

  const hold = (onBack: () => void) =>
    renderHook(({ when }: { when: boolean }) => useBackHold(when, onBack), {
      initialProps: { when: true },
    })

  it.each([
    ['at once', 0],
    ['after a slow browser has kept it waiting', 150],
  ])('does not take its own move for the person’s, %s', async (_name, wait) => {
    const onBack = vi.fn()
    const { rerender, unmount } = hold(onBack)

    // The wait is the hold's own: it gives up on an unanswered move after a second, not before.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    rerender({ when: false })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(window.history.back).toHaveBeenCalledTimes(1)
    rerender({ when: true })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(wait)
    })
    vi.useRealTimers()
    await goBack(realBack)

    expect(onBack).not.toHaveBeenCalled()
    unmount()
  })

  it('still holds the next Back, which the person does press', async () => {
    const onBack = vi.fn()
    const { rerender, unmount } = hold(onBack)

    rerender({ when: false })
    await turn()
    rerender({ when: true })
    await goBack(realBack)
    expect(onSpare()).toBe(true)
    await goBack(realBack)

    expect(onBack).toHaveBeenCalledTimes(1)
    expect(window.location.pathname).toBe('/livre')
    unmount()
  })

  it('goes back once, not past the page, when it is let go twice before the browser has moved', async () => {
    const { rerender } = hold(vi.fn())

    rerender({ when: false })
    await turn()
    rerender({ when: true })
    rerender({ when: false })
    await turn()

    expect(window.history.back).toHaveBeenCalledTimes(1)
  })

  it('leaves no spare entry behind when nothing is held any more', async () => {
    const { rerender } = hold(vi.fn())

    rerender({ when: false })
    await turn()
    await goBack(realBack)

    expect(onSpare()).toBe(false)
    expect(window.location.pathname).toBe('/livre')
  })
})
