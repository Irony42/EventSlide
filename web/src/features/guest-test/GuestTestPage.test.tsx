import { describe, expect, it, vi } from 'vitest'
import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { GuestTestPage } from './GuestTestPage'
import { ApiError } from '../../lib/http'
import { fr } from '../../lib/i18n/fr'
import { flushPromises } from '../../testing/flushPromises'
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

  it('asks to scan the code when it was never given a key, and sends nothing', async () => {
    const api = fakeApi()
    render('/e/camille/test', api)

    // Nothing has expired here: it does not say so.
    expect(screen.getByRole('alert')).toHaveTextContent(fr.preparation.guest.noLink)
    await flushPromises()
    expect(api.uploadPhotos).not.toHaveBeenCalled()
  })

  // Spec 54, 1.3: a reload used to find the address bare and call a brand-new link expired.
  it('still sends the photograph after the page is reloaded', async () => {
    const api = fakeApi({
      uploadPhotos: vi.fn(async () => ({
        results: [{ index: 0, status: 'accepted' as const, photoId: 'p1' }],
      })),
    })
    render('/e/camille/test?test=the-key', api).unmount()
    render('/e/camille/test', api)

    expect(screen.queryByRole('alert')).toBeNull()
    await pick(photo())

    expect(api.uploadPhotos).toHaveBeenCalledWith(
      'camille',
      expect.objectContaining({ testToken: 'the-key' }),
    )
  })

  it('says after a reload that the photograph was sent, and keeps no key', async () => {
    const api = fakeApi({
      uploadPhotos: vi.fn(async () => ({
        results: [{ index: 0, status: 'accepted' as const, photoId: 'p1' }],
      })),
    })
    const first = render('/e/camille/test?test=the-secret-key', api)
    await pick(photo())
    await screen.findByRole('status')
    first.unmount()

    render('/e/camille/test', api)

    expect(screen.getByRole('status').textContent).toBe(fr.preparation.guest.sent)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(JSON.stringify({ ...window.sessionStorage })).not.toContain('the-secret-key')
  })

  it('calls the link expired only once it is: twenty minutes later, on a reload', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-02T17:00:00.000Z'))
    render('/e/camille/test?test=k', fakeApi()).unmount()

    clock.mockReturnValue(Date.parse('2026-12-02T17:20:00.000Z'))
    render('/e/camille/test', fakeApi())

    expect(screen.getByRole('alert')).toHaveTextContent(fr.errors['preparation.testTokenInvalid'])
    expect(JSON.stringify({ ...window.sessionStorage })).not.toContain('"k"')
    clock.mockRestore()
  })

  it('forgets the key while the page stays open past its twenty minutes', async () => {
    vi.useFakeTimers()
    try {
      render('/e/camille/test?test=the-key', fakeApi())

      await act(async () => {
        await vi.advanceTimersByTimeAsync(20 * 60 * 1000)
      })

      expect(screen.getByRole('alert')).toHaveTextContent(fr.errors['preparation.testTokenInvalid'])
      expect(JSON.stringify({ ...window.sessionStorage })).not.toContain('the-key')
    } finally {
      vi.useRealTimers()
    }
  })

  it('offers no retry, and forgets the key, once the server says the link is over', async () => {
    const api = fakeApi({
      uploadPhotos: vi.fn(() => Promise.reject(new ApiError(410, 'preparation.testTokenInvalid'))),
    })
    render('/e/camille/test?test=the-secret-key', api)

    await pick(photo())

    expect(await screen.findByRole('alert')).toHaveTextContent(
      fr.errors['preparation.testTokenInvalid'],
    )
    expect(screen.queryByRole('button')).toBeNull()
    expect(JSON.stringify({ ...window.sessionStorage })).not.toContain('the-secret-key')
  })

  it.each(['guestToken.malformed', 'guestToken.badSignature'])(
    'asks for a fresh scan, and keeps no key, once the access is dead (%s)',
    async (code) => {
      const api = fakeApi({
        uploadPhotos: vi.fn(async () => {
          throw new ApiError(401, code)
        }),
      })
      render('/e/camille/test?test=k', api)
      await pick(photo())

      expect((await screen.findByRole('alert')).textContent).toBe(fr.preparation.guest.noLink)
      expect(screen.queryByRole('button', { name: fr.preparation.guest.retry })).toBeNull()
      expect(window.sessionStorage.length).toBe(0)
    },
  )

  it('forgets the key when one file’s refusal says the link is over', async () => {
    const api = fakeApi({
      uploadPhotos: vi.fn(async () => ({
        results: [{ index: 0, status: 'rejected' as const, code: 'preparation.testTokenInvalid' }],
      })),
    })
    render('/e/camille/test?test=the-key', api)
    await pick(photo())

    expect((await screen.findByRole('alert')).textContent).toBe(
      fr.errors['preparation.testTokenInvalid'],
    )
    expect(window.sessionStorage.getItem('eventslide.guestTest.camille')).not.toContain('the-key')
  })

  it('erases the stale key it finds on a reload', () => {
    window.sessionStorage.setItem(
      'eventslide.guestTest.camille',
      JSON.stringify({ status: 'key', key: 'the-key', until: 1 }),
    )
    render('/e/camille/test', fakeApi())

    expect(window.sessionStorage.getItem('eventslide.guestTest.camille')).not.toContain('the-key')
  })

  it('stops saying the photograph was sent once the test’s time is over', () => {
    window.sessionStorage.setItem(
      'eventslide.guestTest.camille',
      JSON.stringify({ status: 'sent', until: 1 }),
    )
    render('/e/camille/test', fakeApi())

    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.getByRole('alert').textContent).toBe(fr.preparation.guest.noLink)
  })

  it('is not the guest’s upload page: no name, no caption, no list of one’s photographs', () => {
    const api = fakeApi()
    render('/e/camille/test?test=k', api)

    expect(screen.queryByRole('textbox')).toBeNull()
    expect(api.myPhotos).not.toHaveBeenCalled()
  })
})
