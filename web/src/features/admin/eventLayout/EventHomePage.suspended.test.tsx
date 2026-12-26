import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { EventRoutes } from '../testing/eventRoutes'
import { fr } from '../../../lib/i18n/fr'
import { FakeEventSource } from '../../../testing/fakeEventSource'
import {
  aClientLimits,
  anAbout,
  anEventDto,
  fakeApi,
  renderWithProviders,
} from '../../../testing/renderWithProviders'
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
  // The queue, not the guestbook's messages (`?vue=messages`), which a member still reads.
  expect(hrefs.filter((href) => href.endsWith('/moderation'))).toEqual([])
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
