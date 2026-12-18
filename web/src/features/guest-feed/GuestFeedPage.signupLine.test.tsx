import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError } from '../../lib/http'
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

  it('carries nothing once the server says the event is gone, whatever the last read said', async () => {
    let reads = 0
    const api = onABoxWith(
      fakeApi({
        wall: vi.fn(async () => {
          reads += 1
          if (reads > 1) throw new ApiError(404, 'event.notFound')
          return aWallResponse({ items: [aWallItem()], signupInvite: true })
        }),
        myPhotos: vi.fn(async () => ({ items: [] })),
      }),
      'open',
    )
    renderWithProviders(<GuestFeedPage />, {
      api,
      route: `/e/${SLUG}/photos`,
      path: '/e/:slug/photos',
    })
    await screen.findByText(fr.signupInvite.line)

    await userEvent.click(screen.getByRole('button', { name: fr.feed.refresh }))

    expect(await screen.findByRole('heading', { name: fr.feed.unavailable })).toBeVisible()
    expect(screen.queryByText(fr.signupInvite.line)).toBeNull()
  })
})
