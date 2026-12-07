import { act, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../lib/http'
import { fr } from '../../lib/i18n/fr'
import {
  aWallItem,
  aWallResponse,
  anEventDto,
  fakeApi,
  renderWithProviders,
} from '../../testing/renderWithProviders'
import { OWNER_HINT_MS } from './hooks/useOwnerHint'
import { WallPage } from './WallPage'

/**
 * UX pass 07/12, G6: a host who opens the projector's address is told, for a few seconds, how to go
 * full screen and where the settings are. The owner only, once per tab session, and then gone.
 */

const { ownerHintKey: key, ownerHintFullscreen, ownerHintSettings, ownerHintHelp } = fr.wall.panel
const HINT = [
  key('F', ownerHintFullscreen),
  key('R', ownerHintSettings),
  key('?', ownerHintHelp),
].join(' · ')

const ROUTE = '/e/camille-et-sacha/display'
const PATH = '/e/:slug/display'

const renderWall = (role: 'owner' | 'anonymous') => {
  const api = fakeApi({
    wall: vi.fn(async () => aWallResponse({ items: [aWallItem()] })),
    getEvent: vi.fn(async () => {
      if (role === 'anonymous') throw new ApiError(401, 'auth.required')
      return anEventDto({ role: 'owner' })
    }),
  })
  renderWithProviders(<WallPage />, { api, route: ROUTE, path: PATH })
  return api
}

afterEach(() => {
  vi.useRealTimers()
})

describe('the owner hint on a freshly opened wall', () => {
  it('tells the owner the keys, then leaves the wall after a few seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    renderWall('owner')

    expect(await screen.findByText(HINT)).toBeInTheDocument()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(OWNER_HINT_MS + 100)
    })

    expect(screen.queryByText(HINT)).not.toBeInTheDocument()
    // The end of the hint writes the mark that keeps it from coming back on a reload.
    expect(
      window.sessionStorage.getItem('eventslide.wall.ownerHint.camille-et-sacha'),
    ).not.toBeNull()
  })

  it('is not shown again to the same tab session, so a reload of the same tab does not show it to the room again', async () => {
    window.sessionStorage.setItem('eventslide.wall.ownerHint.camille-et-sacha', '1')
    renderWall('owner')
    await screen.findByRole('group', { name: fr.wall.panel.barLabel })

    expect(screen.queryByText(HINT)).not.toBeInTheDocument()
  })

  it('is never shown to a browser that is not the owner', async () => {
    const api = renderWall('anonymous')
    await screen.findByTestId('wall-slide')
    await waitFor(() => expect(api.getEvent).toHaveBeenCalled())

    expect(screen.queryByText(HINT)).not.toBeInTheDocument()
  })
})
