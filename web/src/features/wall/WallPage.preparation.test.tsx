import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { fr } from '../../lib/i18n/fr'
import { joinHost } from '../../lib/joinHost'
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
    // The code is no use without the place to type it, for the phone that cannot scan.
    expect(screen.getByTestId('wall-join')).toHaveTextContent(
      fr.wall.typeCodeAt(joinHost(anEmptyWall().joinUrl ?? '') ?? 'no host'),
    )
    // What the sheet reads to lay the screen out below the banner.
    expect(empty).toHaveAttribute('data-preparation', 'true')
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

/** The sheet gives the QR's room back only under the reveal's lines (spec 54, 1.1). */
describe('WallPage in preparation mode, on a held evening', () => {
  useWallPageEnvironment()

  it('says the draft is held for its reveal', async () => {
    const api = fakeApi({
      wall: wallSequence({
        ...anEmptyWall(),
        preparation: true,
        acceptsGuests: false,
        reveal: {
          enabled: true,
          revealed: false,
          atMs: null,
          serverNowMs: 1_800_000_000_000,
          film: false,
          readyCount: 0,
        },
      }),
    })
    renderWithProviders(<WallPage />, { api, route: ROUTE, path: PATH })

    expect(await screen.findByTestId('wall-empty')).toHaveAttribute('data-preparation', 'held')
  })
})
