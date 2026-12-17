import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { fr } from '../lib/i18n/fr'
import { aGuestInvitePage, fakeApi, renderWithProviders } from '../testing/renderWithProviders'
import { onABoxWith } from '../testing/signupBox'
import { GuestInvitation } from './GuestInvitation'

/**
 * The shared invitation is also the host's preview and what a card is printed from: the "Create your wall" line
 * lives in the guest's page (`GuestInvitePage`) and never here, whatever the payload and the box say.
 */
describe('GuestInvitation (the shared component)', () => {
  it('never carries the "Create your wall" line, the host’s preview included', async () => {
    const api = onABoxWith(fakeApi(), 'open')
    renderWithProviders(
      <GuestInvitation
        page={aGuestInvitePage({ signupInvite: true })}
        token="7QX0M4TZ2KD9WB3H"
        readAt={Date.parse('2026-11-21T10:00:00Z')}
        interactive={false}
        onRefresh={vi.fn()}
      />,
      { api },
    )
    await vi.waitFor(() => expect(api.about).toHaveBeenCalled())

    expect(screen.queryByText(fr.signupInvite.lineInvitation)).toBeNull()
    expect(screen.queryByText(fr.signupInvite.line)).toBeNull()
    expect(screen.queryByRole('link', { name: new RegExp(fr.signupInvite.action) })).toBeNull()
  })
})
