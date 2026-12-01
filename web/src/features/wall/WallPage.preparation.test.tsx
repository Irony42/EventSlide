import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { fr } from '../../lib/i18n/fr'
import { fakeApi, renderWithProviders } from '../../testing/renderWithProviders'
import { WallPage } from './WallPage'
import {
  PATH,
  ROUTE,
  aPopulatedWall,
  useWallPageEnvironment,
  wallSequence,
  withoutJoinCode,
} from './testing/wallPageHarness'

/** A draft's wall, served for the rehearsal (spec 38): a banner, and no invitation to read off the screen. */
describe('WallPage in preparation mode', () => {
  useWallPageEnvironment()

  it('tells the room it is the preparation, in a banner that is also announced', async () => {
    const api = fakeApi({
      wall: wallSequence({ ...withoutJoinCode(aPopulatedWall()), preparation: true }),
    })
    renderWithProviders(<WallPage />, { api, route: ROUTE, path: PATH })

    const banner = await screen.findByTestId('wall-preparation-banner')

    expect(banner.textContent).toBe(fr.preparation.wallBanner)
    expect(banner).toHaveAttribute('role', 'status')
  })

  it('has no banner on the evening’s own wall', async () => {
    const api = fakeApi({ wall: wallSequence(aPopulatedWall()) })
    renderWithProviders(<WallPage />, { api, route: ROUTE, path: PATH })
    await screen.findByTestId('wall-slide')

    expect(screen.queryByTestId('wall-preparation-banner')).toBeNull()
  })
})
