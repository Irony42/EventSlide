import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { EventRoutes } from '../testing/eventRoutes'
import { fr } from '../../../lib/i18n/fr'
import { FakeEventSource } from '../../../testing/fakeEventSource'
import {
  aClientLimits,
  anAbout,
  anEventDto,
  eventSettings,
  fakeApi,
  renderWithProviders,
} from '../../../testing/renderWithProviders'
import { aRevealBlock } from '../../../testing/revealFixtures'
import type { ClientLimitsDto, EventDto } from '../../../lib/api/dto'

/** A suspended client's event is read and nothing else: the page says so and offers no more. */
const renderHome = (event: Partial<EventDto>, limits: readonly ClientLimitsDto[]) => {
  const api = fakeApi({
    getEvent: vi.fn(async () => anEventDto(event)),
    about: vi.fn(async () =>
      anAbout({
        features: {
          siteAdmin: true,
          forgotPassword: false,
          hostMail: false,
          signup: 'off',
          customSlugs: true,
          slugSuffix: 'none',
        },
      }),
    ),
    myLimits: vi.fn(async () => ({ clients: limits })),
  })
  renderWithProviders(<EventRoutes />, { api, route: '/admin/events/camille-et-sacha' })
  return api
}

beforeEach(() => {
  FakeEventSource.reset()
  vi.stubGlobal('EventSource', FakeEventSource)
})
afterEach(() => vi.unstubAllGlobals())

const SUSPENDED = { status: 'live', suspended: true, pendingCount: 2, photoCount: 5 } as const

/** Every way in to something the server refuses. */
const expectNothingRefused = () => {
  const hrefs = screen.queryAllByRole('link').map((link) => link.getAttribute('href') ?? '')
  for (const refused of ['/display', '/remote', '/join/', '/new?from=', '/test']) {
    expect(hrefs.filter((href) => href.includes(refused))).toEqual([])
  }
  expect(hrefs.filter((href) => href.includes('/moderation'))).toEqual([])
  expect(screen.queryByRole('button', { name: fr.admin.closeEvent })).toBeNull()
  expect(screen.queryByRole('button', { name: fr.admin.tourButton })).toBeNull()
  expect(screen.queryByRole('button', { name: fr.admin.rotateJoinCode })).toBeNull()
}

describe('EventHomePage of a suspended client', () => {
  it('tells its member so, and offers none of what is refused', async () => {
    const api = renderHome(SUSPENDED, [aClientLimits({ suspended: true })])

    expect(await screen.findByText(fr.clientSpace.suspendedTitle)).toBeVisible()
    expectNothingRefused()
    expect(api.moderationQueue).not.toHaveBeenCalled()
  })

  it('tells someone who is only invited to the event without calling the account theirs', async () => {
    renderHome({ ...SUSPENDED, role: 'moderator' }, [])

    expect(await screen.findByText(fr.errors['client.suspended'])).toBeVisible()
    expect(screen.queryByText(fr.clientSpace.suspendedTitle)).toBeNull()
    expectNothingRefused()
  })
})

describe('EventHomePage of a suspended client, once the evening is over', () => {
  const account = [aClientLimits({ suspended: true })]
  const PURGE = {
    at: '2030-01-01T00:00:00.000Z',
    notice: null,
    voices: { secret: 0, pending: 0 },
    serverNowMs: Date.parse('2026-12-27T00:00:00.000Z'),
  }
  const CLOSED = { ...SUSPENDED, status: 'closed' } as const
  const hrefs = () => screen.queryAllByRole('link').map((link) => link.getAttribute('href') ?? '')
  const takesTheAlbum = () => hrefs().some((href) => href.endsWith('/album.zip'))

  it('keeps the album download of a client being offboarded, which the server still serves', async () => {
    renderHome({ ...CLOSED, purge: { ...PURGE, offboarding: true } }, account)

    await screen.findByText(fr.clientSpace.suspendedTitle)
    await waitFor(() => expect(takesTheAlbum()).toBe(true))
  })

  it('offers no album of a client suspended without an offboarding', async () => {
    renderHome({ ...CLOSED, purge: { ...PURGE, offboarding: false } }, account)

    await screen.findByText(fr.clientSpace.suspendedTitle)
    expect(takesTheAlbum()).toBe(false)
  })

  it('asks nothing about the photos left waiting, nor to remove any', async () => {
    renderHome({ ...CLOSED, settings: eventSettings({ moderation: 'auto' }) }, account)

    await screen.findByText(fr.clientSpace.suspendedTitle)
    expect(screen.queryByText(fr.admin.afterPendingNotice, { exact: false })).toBeNull()
    expect(screen.queryByRole('link', { name: fr.admin.afterPendingAction })).toBeNull()
    expectNothingRefused()
  })

  it('offers no card to send an album the server would not serve', async () => {
    const api = renderHome({ ...CLOSED, publishedCount: 5 }, account)

    await screen.findByText(fr.clientSpace.suspendedTitle)
    expect(api.shareLink).not.toHaveBeenCalled()
  })

  it('draws no reveal to press and no screen to take a photo off', async () => {
    const reveal = { ...aRevealBlock(), readyCount: 3 }
    const api = renderHome(
      {
        ...SUSPENDED,
        reveal,
        settings: eventSettings({
          moderation: 'auto',
          reveal: { enabled: true, at: null, film: false },
        }),
      },
      account,
    )

    await screen.findByText(fr.clientSpace.suspendedTitle)
    expect(screen.queryByRole('button', { name: fr.reveal.revealNow })).toBeNull()
    expect(screen.queryByText(fr.removeFromScreen.title)).toBeNull()
    expect(api.moderationQueue).not.toHaveBeenCalled()
  })

  it('draws no remover for a live screen that publishes on arrival', async () => {
    renderHome({ ...SUSPENDED, settings: eventSettings({ moderation: 'auto' }) }, account)

    await screen.findByText(fr.clientSpace.suspendedTitle)
    expect(screen.queryByText(fr.removeFromScreen.title)).toBeNull()
  })

  it('does not call the account theirs when the reader has another that is in good standing', async () => {
    renderHome(SUSPENDED, [aClientLimits({ suspended: false })])

    expect(await screen.findByText(fr.errors['client.suspended'])).toBeVisible()
    expect(screen.queryByText(fr.clientSpace.suspendedTitle)).toBeNull()
  })
})
