import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { RailLabel } from './RailLabel'
import { RAIL_LABEL_DELAY_MS, railLabelProps } from './railLabelProps'

/** A rail of one entry, whose note and presence the test changes between renders. */
function Rail({ note, present = true }: { readonly note: string; readonly present?: boolean }) {
  const [nav, setNav] = useState<HTMLElement | null>(null)
  return (
    <nav ref={setNav}>
      <RailLabel nav={nav} enabled />
      {present ? (
        <a href="/moderation" {...railLabelProps('Modération', note, 'warning')}>
          M
        </a>
      ) : null}
    </nav>
  )
}

const label = () => screen.queryByTestId('rail-label')

/** The mouse rests on the entry long enough for its name to show. */
const restOnEntry = () => {
  fireEvent.pointerOver(screen.getByRole('link'), { pointerType: 'mouse' })
  act(() => vi.advanceTimersByTime(RAIL_LABEL_DELAY_MS))
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('RailLabel', () => {
  it('reads the badge again when its count moves under a resting mouse', async () => {
    const view = render(<Rail note="3 photos en attente" />)
    restOnEntry()
    expect(label()).toHaveTextContent('3 photos en attente')

    await act(async () => view.rerender(<Rail note="4 photos en attente" />))

    expect(label()).toHaveTextContent('4 photos en attente')
  })

  it('goes with an entry that leaves the menu under the mouse', async () => {
    const view = render(<Rail note="3 photos en attente" />)
    restOnEntry()

    await act(async () => view.rerender(<Rail note="3 photos en attente" present={false} />))

    expect(label()).toBeNull()
  })
})
