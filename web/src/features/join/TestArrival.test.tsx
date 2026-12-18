import { describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { Route, Routes, useLocation } from 'react-router-dom'
import { JoinPage } from './JoinPage'
import { readRememberedGuestSession } from '../../lib/guestSession'
import { ApiError } from '../../lib/http'
import { fr } from '../../lib/i18n/fr'
import {
  aJoinResponse,
  aPublicEvent,
  fakeApi,
  renderWithProviders,
} from '../../testing/renderWithProviders'
import type { Api } from '../../lib/api/client'

/** Stands in for the lean test page, and shows where the phone was taken. */
function TestScreen() {
  const location = useLocation()
  return <p>test page {location.pathname + location.search}</p>
}

const renderArrival = (route: string, api: Api) =>
  renderWithProviders(
    <Routes>
      <Route path="/join/:code" element={<JoinPage />} />
      <Route path="/e/:slug/test" element={<TestScreen />} />
    </Routes>,
    { route, api },
  )

/** The rehearsal's arrival (spec 38): `?test=` makes `/join/:code` the host's helper's way in, not a welcome. */
describe('JoinPage with ?test=', () => {
  it('sends the key once, with no name, and takes the phone to the lean test page', async () => {
    const api = fakeApi({
      join: vi.fn(async () => aJoinResponse({ event: aPublicEvent({ slug: 'camille' }) })),
    })

    renderArrival('/join/H7K2QM?test=the-key', api)

    expect(await screen.findByText('test page /e/camille/test?test=the-key')).toBeVisible()
    expect(api.join).toHaveBeenCalledTimes(1)
    expect(api.join).toHaveBeenCalledWith('H7K2QM', null, 'the-key')
  })

  it('does not make this phone a guest of the evening: nothing is remembered', async () => {
    const api = fakeApi({
      join: vi.fn(async () => aJoinResponse({ event: aPublicEvent({ slug: 'camille' }) })),
    })

    renderArrival('/join/H7K2QM?test=the-key', api)
    await screen.findByText(/^test page /)

    expect(readRememberedGuestSession()).toBeNull()
  })

  it('says a link that expired is expired, and goes nowhere', async () => {
    const api = fakeApi({
      join: vi.fn(() => Promise.reject(new ApiError(410, 'preparation.testTokenInvalid'))),
    })

    renderArrival('/join/H7K2QM?test=old', api)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      fr.errors['preparation.testTokenInvalid'],
    )
    await waitFor(() => expect(screen.queryByText(/^test page /)).toBeNull())
  })

  it('says the same of a draft that answers a bad key as an unknown code (404)', async () => {
    const api = fakeApi({ join: vi.fn(() => Promise.reject(new ApiError(404, 'event.notFound'))) })

    renderArrival('/join/H7K2QM?test=old', api)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      fr.errors['preparation.testTokenInvalid'],
    )
  })

  it('stays the usual welcome without the key, and with an empty one', async () => {
    const api = fakeApi({
      join: vi.fn(async () => aJoinResponse({ event: aPublicEvent({ name: 'Kermesse' }) })),
    })

    renderArrival('/join/H7K2QM?test=', api)

    expect(await screen.findByRole('heading', { name: fr.join.welcome('Kermesse') })).toBeVisible()
    expect(api.join).toHaveBeenCalledWith('H7K2QM', null, undefined, 'fr')
  })
})
