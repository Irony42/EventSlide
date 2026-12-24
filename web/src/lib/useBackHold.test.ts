import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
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

    await new Promise<void>((resolve) => {
      window.addEventListener('popstate', () => window.setTimeout(resolve, 10), { once: true })
      window.history.back()
    })
    expect(window.history.scrollRestoration).toBe('manual')

    rerender({ when: false })
    await waitFor(() => expect(window.history.scrollRestoration).toBe('auto'))
  })
})
