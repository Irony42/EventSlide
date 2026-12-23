import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { fr } from '../../lib/i18n/fr'
import { fakeApi, renderWithProviders } from '../../testing/renderWithProviders'
import { WallPage } from './WallPage'
import {
  PATH,
  ROUTE,
  anEmptyWall,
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

  it('greets the room on a draft’s empty wall, and never thanks it: the evening has not happened (spec 54, 1.1)', async () => {
    const api = fakeApi({
      wall: wallSequence({
        ...anEmptyWall(),
        preparation: true,
        acceptsGuests: false,
        brand: { welcomeMessage: 'Venez danser', logoUrl: null },
      }),
    })
    renderWithProviders(<WallPage />, { api, route: ROUTE, path: PATH })

    const empty = await screen.findByTestId('wall-empty')

    expect(empty).not.toHaveTextContent(fr.wall.emptyClosed)
    expect(empty).not.toHaveTextContent(fr.carton.eyebrowThanks)
    expect(empty).toHaveTextContent(anEmptyWall().event.name)
    expect(screen.getByTestId('wall-welcome')).toHaveTextContent('Venez danser')
    expect(screen.getByTestId('wall-join')).toHaveTextContent(anEmptyWall().joinCode ?? 'no code')
    expect(screen.getByTitle(fr.wall.qrTitle)).toBeInTheDocument()
  })

  it('asks for no photograph under the banner that says none can be sent yet (spec 54, 1.1)', async () => {
    const api = fakeApi({
      wall: wallSequence({ ...anEmptyWall(), preparation: true, acceptsGuests: false }),
    })
    renderWithProviders(<WallPage />, { api, route: ROUTE, path: PATH })

    const join = await screen.findByTestId('wall-join')

    expect(join).not.toHaveTextContent(fr.carton.eyebrowShare)
    expect(join).not.toHaveTextContent(fr.carton.scanPrompt)
  })

  it('keeps the thanks for the evening that is over (spec 54, 1.1)', async () => {
    const api = fakeApi({ wall: wallSequence({ ...anEmptyWall(), acceptsGuests: false }) })
    renderWithProviders(<WallPage />, { api, route: ROUTE, path: PATH })

    const empty = await screen.findByTestId('wall-empty')

    expect(empty).toHaveTextContent(fr.wall.emptyClosed)
    expect(screen.queryByTestId('wall-join')).toBeNull()
  })

  it('has no banner on the evening’s own wall', async () => {
    const api = fakeApi({ wall: wallSequence(aPopulatedWall()) })
    renderWithProviders(<WallPage />, { api, route: ROUTE, path: PATH })
    await screen.findByTestId('wall-slide')

    expect(screen.queryByTestId('wall-preparation-banner')).toBeNull()
  })
})
