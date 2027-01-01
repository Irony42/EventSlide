import { waitFor } from '@testing-library/react'
import { expect } from 'vitest'

/** Whether the history is on the spare entry of a hold on Back (`lib/useBackHold`). */
export const backIsHeld = (): boolean => {
  const state: unknown = window.history.state
  return typeof state === 'object' && state !== null && 'eventslideLeaveGuard' in state
}

/**
 * Waits until no hold on Back (`lib/useBackHold`) is left on the history: a hold let go takes its
 * spare entry off a moment later, and jsdom answers that move later still. Call it after the page
 * is unmounted or the hold let go, so that the move does not land in what comes next. The shared
 * setup does it after every test; a test calls it itself to go on once Back is free.
 */
export const historyGivenBack = async (): Promise<void> => {
  await waitFor(() => expect(backIsHeld()).toBe(false))
  // The hold answers that move one timer turn later (the scroll restoration). Timers of the same
  // delay run in the order they were set, so it has run when this one does.
  await new Promise<void>((resolve) => setTimeout(resolve, 0))
}
