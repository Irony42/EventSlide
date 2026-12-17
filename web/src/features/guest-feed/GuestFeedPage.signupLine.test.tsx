import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { rememberGuestSession } from '../../lib/guestSession'
import { fr } from '../../lib/i18n/fr'
import {
  aPrivacyNoticeState,
  aPublicEvent,
  aWallItem,
  aWallResponse,
  fakeApi,
  renderWithProviders,
} from '../../testing/renderWithProviders'
import { aboutApplied, onABoxWith } from '../../testing/signupBox'
import type { WallResponse } from '../../lib/api/dto'
import { GuestFeedPage } from './GuestFeedPage'

const SLUG = 'camille-et-sacha'

const renderFeed = (wall: Partial<WallResponse>, mode: 'off' | 'open' = 'open') => {
  const api = onABoxWith(
    fakeApi({
      wall: vi.fn(async () => aWallResponse({ items: [aWallItem()], ...wall })),
      myPhotos: vi.fn(async () => ({ items: [] })),
    }),
    mode,
  )
  renderWithProviders(<GuestFeedPage />, {
    api,
    route: `/e/${SLUG}/photos`,
    path: '/e/:slug/photos',
  })
  return api
}

describe('GuestFeedPage, the "Create your wall" line', () => {
  beforeEach(() => {
    rememberGuestSession({
      event: aPublicEvent(),
      displayName: 'Léa',
      privacyNotice: aPrivacyNoticeState(),
    })
  })

  it('carries the line after the photographs, in this tab, towards /signup?from=feed', async () => {
    renderFeed({ signupInvite: true })

    const text = await screen.findByText(fr.signupInvite.line)
    const link = screen.getByRole('link', { name: new RegExp(fr.signupInvite.action) })

    expect(link.getAttribute('href')).toBe('/signup?from=feed')
    expect(link).not.toHaveAttribute('target')
    // Never between the photographs: the list comes first in the page.
    const list = screen.getByRole('list')
    expect(list.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('carries nothing when the host turned it off', async () => {
    const api = renderFeed({ signupInvite: false })
    await screen.findByRole('heading', { level: 1, name: fr.feed.title })
    await aboutApplied(api)

    expect(screen.queryByText(fr.signupInvite.line)).toBeNull()
  })

  it('carries nothing on a box with signup off', async () => {
    const api = renderFeed({ signupInvite: true }, 'off')
    await screen.findByRole('heading', { level: 1, name: fr.feed.title })
    await aboutApplied(api)

    expect(screen.queryByText(fr.signupInvite.line)).toBeNull()
  })

  it('does not carry it with the reaction or save controls: it is not inside a photograph’s card', async () => {
    renderFeed({ signupInvite: true })

    const text = await screen.findByText(fr.signupInvite.line)

    expect(text.closest('li')).toBeNull()
  })
})
