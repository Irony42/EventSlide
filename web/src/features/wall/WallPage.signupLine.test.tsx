import { describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import { fr } from '../../lib/i18n/fr'
import { fakeApi, renderWithProviders } from '../../testing/renderWithProviders'
import { onABoxWith } from '../../testing/signupBox'
import { WallPage } from './WallPage'
import {
  PATH,
  ROUTE,
  aPopulatedWall,
  useWallPageEnvironment,
  wallSequence,
} from './testing/wallPageHarness'

/**
 * The projector reads the same payload as the guest's feed, and that payload carries `signupInvite`. The room
 * is not who is being asked: the wall renders no link to a signup, whatever the payload and the box say.
 */
describe('WallPage, the "Create your wall" line', () => {
  useWallPageEnvironment()

  it('never renders the create-your-wall line, even when the payload says on and the box takes signups', async () => {
    const api = onABoxWith(
      fakeApi({ wall: wallSequence(aPopulatedWall({ signupInvite: true })) }),
      'open',
    )
    renderWithProviders(<WallPage />, { api, route: ROUTE, path: PATH })
    await screen.findByTestId('wall-slide')
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(screen.queryByText(fr.signupInvite.line)).toBeNull()
    expect(screen.queryByText(fr.signupInvite.lineInvitation)).toBeNull()
    expect(screen.queryByRole('link', { name: new RegExp(fr.signupInvite.action) })).toBeNull()
    expect(document.querySelector('a[href*="/signup"]')).toBeNull()
  })
})
