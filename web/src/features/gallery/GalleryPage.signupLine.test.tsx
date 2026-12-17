import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { ApiError } from '../../lib/http'
import { fr } from '../../lib/i18n/fr'
import { aGallery, fakeApi, renderWithProviders } from '../../testing/renderWithProviders'
import { aboutApplied, onABoxWith } from '../../testing/signupBox'
import { GalleryPage } from './GalleryPage'

const TOKEN = 'Q'.repeat(43)

const renderAlbum = (signupInvite: boolean, mode: 'off' | 'open' = 'open') => {
  const api = onABoxWith(fakeApi({ gallery: vi.fn(async () => aGallery({ signupInvite })) }), mode)
  renderWithProviders(<GalleryPage />, { api, route: `/g/${TOKEN}`, path: '/g/:token' })
  return api
}

describe('GalleryPage, the "Create your wall" line', () => {
  it('carries the line, towards /signup?from=gallery, when the host left it on and the box takes signups', async () => {
    renderAlbum(true)

    expect(await screen.findByText(fr.signupInvite.line)).toBeVisible()
    expect(
      screen.getByRole('link', { name: new RegExp(fr.signupInvite.action) }).getAttribute('href'),
    ).toBe('/signup?from=gallery')
  })

  it('carries nothing when the host turned it off', async () => {
    const api = renderAlbum(false)
    await screen.findByRole('heading', { level: 1, name: 'Camille & Sacha' })
    await aboutApplied(api)

    expect(screen.queryByText(fr.signupInvite.line)).toBeNull()
  })

  it('carries nothing on a box with signup off', async () => {
    const api = renderAlbum(true, 'off')
    await screen.findByRole('heading', { level: 1, name: 'Camille & Sacha' })
    await aboutApplied(api)

    expect(screen.queryByText(fr.signupInvite.line)).toBeNull()
  })

  it('carries nothing on the password screen, which knows nothing of the evening', async () => {
    renderWithProviders(<GalleryPage />, {
      api: onABoxWith(
        fakeApi({
          gallery: vi.fn(async () => {
            throw new ApiError(401, 'gallery.passwordRequired')
          }),
        }),
        'open',
      ),
      route: `/g/${TOKEN}`,
      path: '/g/:token',
    })
    await screen.findByText(fr.gallery.lockedTitle)

    expect(screen.queryByText(fr.signupInvite.line)).toBeNull()
  })
})
