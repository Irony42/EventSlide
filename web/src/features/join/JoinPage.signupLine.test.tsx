import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import { fr } from '../../lib/i18n/fr'
import {
  aJoinResponse,
  aPublicEvent,
  fakeApi,
  renderWithProviders,
} from '../../testing/renderWithProviders'
import { onABoxWith } from '../../testing/signupBox'
import { installDialogStub } from '../../testing/dialogStub'
import { JoinPage } from './JoinPage'

installDialogStub()

describe('JoinPage, the "Create your wall" line', () => {
  it('never carries it: a guest arriving is not who is being asked', async () => {
    const api = onABoxWith(
      fakeApi({
        join: vi.fn(async () => aJoinResponse({ event: aPublicEvent({ name: 'Kermesse' }) })),
      }),
      'open',
    )
    renderWithProviders(
      <Routes>
        <Route path="/join/:code" element={<JoinPage />} />
      </Routes>,
      { route: '/join/H7K2QM', api },
    )
    await screen.findByRole('heading', { name: fr.join.welcome('Kermesse') })
    await vi.waitFor(() => expect(api.about).toHaveBeenCalled())

    expect(screen.queryByText(fr.signupInvite.line)).toBeNull()
    expect(document.querySelector('a[href*="/signup"]')).toBeNull()
  })
})
