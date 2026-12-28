import { afterEach, describe, expect, it } from 'vitest'
import { useState } from 'react'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { installDialogStub } from '../../../testing/dialogStub'
import { renderWithProviders } from '../../../testing/renderWithProviders'
import { BookPhoneScreen } from './BookPhoneScreen'
import { historyGivenBack } from '../../../testing/historyGivenBack'

installDialogStub()

// A hold let go takes its history entry off a moment later: not during the next test.
afterEach(async () => {
  cleanup()
  await historyGivenBack()
})

const TABS = [
  { id: 'style', label: 'Style' },
  { id: 'cover', label: 'Couverture' },
]

function Harness() {
  const [sheet, setSheet] = useState<string | null>(null)
  return (
    <div>
      <header data-testid="covered">Site</header>
      <BookPhoneScreen
        back={{ to: '/', label: 'Retour' }}
        title="Livre"
        book={<p>Page</p>}
        tabs={TABS}
        onTab={setSheet}
        sheet={
          sheet === null
            ? null
            : {
                id: sheet,
                label: sheet,
                // Each content has its own button: the one focused goes away with the tab.
                content: (
                  <button type="button" key={sheet} onClick={() => setSheet('cover')}>
                    {'choix ' + sheet}
                  </button>
                ),
              }
        }
        onCloseSheet={() => setSheet(null)}
        primary={<button type="button">Créer</button>}
      />
    </div>
  )
}

const render = () => {
  const view = renderWithProviders(<Harness />, { route: '/', path: '/' })
  return { ...view, user: userEvent.setup() }
}
const tab = (name: string, scope: HTMLElement = document.body) =>
  within(scope).getByRole('button', { name })

describe('the phone screen of the book (spec 53, P17)', () => {
  it('takes what it covers out of reach, and gives it back when it goes', () => {
    const { unmount } = render()
    const covered = screen.getByTestId('covered')
    expect(covered.inert).toBe(true)
    unmount()
    expect(covered.inert).toBe(false)
  })

  it('has its tabs inside the open sheet, and keeps the focus there when the content changes', async () => {
    const { user } = render()
    await user.click(tab('Style'))
    const sheet = screen.getByRole('dialog', { name: 'style' })
    // The button pressed goes away with its content: the focus must not fall out of the sheet.
    await user.click(within(sheet).getByRole('button', { name: 'choix style' }))
    const next = screen.getByRole('dialog', { name: 'cover' })
    expect(next.contains(document.activeElement)).toBe(true)
  })

  it('puts the sheet down on a second touch of its tab', async () => {
    const { user } = render()
    await user.click(tab('Style'))
    await user.click(tab('Style', screen.getByRole('dialog', { name: 'style' })))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('gives the focus back to the tab that was open, not the first one touched', async () => {
    const { user } = render()
    await user.click(tab('Style'))
    await user.click(tab('Couverture', screen.getByRole('dialog', { name: 'style' })))
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(tab('Couverture')).toHaveFocus()
  })
})
