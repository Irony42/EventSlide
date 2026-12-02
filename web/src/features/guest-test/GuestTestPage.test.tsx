import { describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { GuestTestPage } from './GuestTestPage'
import { ApiError } from '../../lib/http'
import { fr } from '../../lib/i18n/fr'
import { fakeApi, renderWithProviders } from '../../testing/renderWithProviders'
import type { Api } from '../../lib/api/client'

const render = (route: string, api: Api) =>
  renderWithProviders(
    <Routes>
      <Route path="/e/:slug/test" element={<GuestTestPage />} />
    </Routes>,
    { route, api },
  )

const photo = () => new File(['bytes'], 'selfie.jpg', { type: 'image/jpeg' })

const pick = async (file: File) => {
  const input = screen.getByLabelText(fr.preparation.guest.pick)
  await userEvent.upload(input, file)
}

/** The rehearsal's phone (spec 38): one photograph, a banner that says it will be erased, nothing of the evening. */
describe('GuestTestPage', () => {
  it('says in a fixed banner that the photograph will be erased', () => {
    render('/e/camille/test?test=k', fakeApi())

    expect(screen.getByTestId('guest-test-banner').textContent).toBe(fr.preparation.guest.banner)
  })

  it('takes the key out of the address once it has read it, and still sends it', async () => {
    window.history.replaceState(null, '', '/e/camille/test?test=the-key')
    const api = fakeApi({
      uploadPhotos: vi.fn(async () => ({
        results: [{ index: 0, status: 'accepted' as const, photoId: 'p1' }],
      })),
    })
    render('/e/camille/test?test=the-key', api)

    await waitFor(() => expect(window.location.search).toBe(''))
    await pick(photo())

    expect(api.uploadPhotos).toHaveBeenCalledWith(
      'camille',
      expect.objectContaining({ testToken: 'the-key' }),
    )
  })

  it('sends the one photograph with the rehearsal’s key and says where to look next', async () => {
    const api = fakeApi({
      uploadPhotos: vi.fn(async () => ({
        results: [{ index: 0, status: 'accepted' as const, photoId: 'p1' }],
      })),
    })
    render('/e/camille/test?test=the-key', api)

    const file = photo()
    await pick(file)

    expect(api.uploadPhotos).toHaveBeenCalledWith('camille', {
      files: [file],
      testToken: 'the-key',
    })
    expect((await screen.findByRole('status')).textContent).toBe(fr.preparation.guest.sent)
  })

  it('offers no way to send a second photograph once one is sent', async () => {
    render(
      '/e/camille/test?test=k',
      fakeApi({
        uploadPhotos: vi.fn(async () => ({
          results: [{ index: 0, status: 'accepted' as const, photoId: 'p1' }],
        })),
      }),
    )
    await pick(photo())
    await screen.findByRole('status')

    expect(screen.queryByRole('button', { name: fr.preparation.guest.pick })).toBeNull()
  })

  it('says why a photograph was refused, and lets the same one be tried again', async () => {
    const api = fakeApi({
      uploadPhotos: vi.fn(async () => ({
        results: [{ index: 0, status: 'rejected' as const, code: 'preparation.testAlreadySent' }],
      })),
    })
    render('/e/camille/test?test=k', api)

    await pick(photo())

    expect(await screen.findByRole('alert')).toHaveTextContent(
      fr.errors['preparation.testAlreadySent'],
    )
    expect(screen.getByRole('button', { name: fr.preparation.guest.retry })).toBeEnabled()
  })

  it('says a link that expired is expired, when the whole request is refused', async () => {
    const api = fakeApi({
      uploadPhotos: vi.fn(() => Promise.reject(new ApiError(410, 'preparation.testTokenInvalid'))),
    })
    render('/e/camille/test?test=k', api)

    await pick(photo())

    expect(await screen.findByRole('alert')).toHaveTextContent(
      fr.errors['preparation.testTokenInvalid'],
    )
  })

  it('refuses to start with no key in the address, and sends nothing', async () => {
    const api = fakeApi()
    render('/e/camille/test', api)

    expect(screen.getByRole('alert')).toHaveTextContent(fr.errors['preparation.testTokenInvalid'])
    await waitFor(() => expect(api.uploadPhotos).not.toHaveBeenCalled())
  })

  it('is not the guest’s upload page: no name, no caption, no list of one’s photographs', () => {
    const api = fakeApi()
    render('/e/camille/test?test=k', api)

    expect(screen.queryByRole('textbox')).toBeNull()
    expect(api.myPhotos).not.toHaveBeenCalled()
  })
})
