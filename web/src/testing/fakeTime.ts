import { act } from '@testing-library/react'
import { onTestFinished, vi } from 'vitest'

/**
 * Makes the page's timers the test's, for an assertion that something is *not* done after a wait.
 *
 * Call it before the gesture that arms the timer: one armed earlier stays on the real clock. The
 * date carries on from where it is, frozen or not, and `shouldAdvanceTime` keeps `findBy*`,
 * `waitFor` and user-event moving. The real clock comes back when the test ends.
 *
 * `setInterval` stays real (`waitFor` polls with it): this proves nothing about a poll. A test of
 * one fakes the interval itself, before the page is drawn.
 */
export const holdTimers = (): void => {
  const now = new Date()
  vi.useFakeTimers({
    toFake: ['Date', 'setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'],
    now,
    shouldAdvanceTime: true,
  })
  onTestFinished(() => void vi.useRealTimers())
}

/** Runs the held timers due within `ms`, with React's updates applied. See {@link holdTimers}. */
export const passTime = (ms: number): Promise<void> =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
