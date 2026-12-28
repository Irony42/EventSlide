import { waitFor } from '@testing-library/react'
import { expect } from 'vitest'

/**
 * Waits until no hold on Back (`lib/useBackHold`) is left on the history: a hold let go takes its
 * spare entry off a moment later, and jsdom answers that move later still. Call it after the page
 * is unmounted or the hold let go, so that the move does not land in what comes next.
 */
export const historyGivenBack = async (): Promise<void> => {
  await waitFor(() => {
    const state: unknown = window.history.state
    expect(typeof state === 'object' && state !== null && 'eventslideLeaveGuard' in state).toBe(
      false,
    )
  })
  // The hold answers that move one timer turn later (the scroll restoration). Timers of the same
  // delay run in the order they were set, so it has run when this one does.
  await new Promise<void>((resolve) => setTimeout(resolve, 0))
}
