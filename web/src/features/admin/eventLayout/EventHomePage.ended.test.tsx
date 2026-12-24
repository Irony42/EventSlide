import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { EventRoutes } from '../testing/eventRoutes'
import { fr } from '../../../lib/i18n/fr'
import { FakeEventSource } from '../../../testing/fakeEventSource'
import { anEventDto, fakeApi, renderWithProviders } from '../../../testing/renderWithProviders'
import type { EventDto } from '../../../lib/api/dto'

/** Revue UX 07/12, H9: after the evening the home page leads with the memories, not the join card. */
const renderHome = (event: Partial<EventDto>) => {
  const api = fakeApi({ getEvent: vi.fn(async () => anEventDto(event)) })
  renderWithProviders(<EventRoutes />, { api, route: '/admin/events/camille-et-sacha' })
}

beforeEach(() => {
  FakeEventSource.reset()
  vi.stubGlobal('EventSource', FakeEventSource)
})
afterEach(() => vi.unstubAllGlobals())

describe('EventHomePage once the evening is over', () => {
  it('shows the album card above the feedback card on a closed event with published photos', async () => {
    const api = fakeApi({
      getEvent: vi.fn(async () =>
        anEventDto({ status: 'closed', photoCount: 3, publishedCount: 3 }),
      ),
      myFeedback: vi.fn(async () => ({
        enabled: true,
        site: 'eventslide.fr',
        ask: {
          eventSlug: 'camille-et-sacha',
          eventName: 'Camille & Sacha',
          timeZone: 'Europe/Paris',
          photoCount: 3,
          startsAt: null,
        },
        feedback: null,
      })),
    })
    renderWithProviders(<EventRoutes />, { api, route: '/admin/events/camille-et-sacha' })

    const album = await screen.findByRole('heading', { name: fr.albumCard.title })
    const feedback = await screen.findByRole('heading', { name: fr.feedback.cardTitle })
    expect(album.compareDocumentPosition(feedback) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('does not show it for a closed event with only pending photos, and never reads the link', async () => {
    const api = fakeApi({
      getEvent: vi.fn(async () =>
        anEventDto({ status: 'closed', photoCount: 3, pendingCount: 3, publishedCount: 0 }),
      ),
    })
    renderWithProviders(<EventRoutes />, { api, route: '/admin/events/camille-et-sacha' })

    expect(await screen.findByText(fr.admin.accessEndedHint)).toBeVisible()
    expect(screen.queryByText(fr.albumCard.title)).toBeNull()
    expect(api.shareLink).not.toHaveBeenCalled()
  })

  it('does not read the link of a live event', async () => {
    const api = fakeApi({
      getEvent: vi.fn(async () => anEventDto({ status: 'live', publishedCount: 3, photoCount: 3 })),
    })
    renderWithProviders(<EventRoutes />, { api, route: '/admin/events/camille-et-sacha' })

    expect(await screen.findByRole('link', { name: fr.admin.printCards })).toBeVisible()
    expect(api.shareLink).not.toHaveBeenCalled()
  })

  it('offers the photo book beside the album, and demotes the join card', async () => {
    renderHome({ status: 'closed', pendingCount: 0 })

    expect(await screen.findByText(fr.admin.accessEndedHint)).toBeVisible()
    expect(screen.getByRole('link', { name: fr.admin.accessEndedLink })).toBeVisible()
    expect(screen.queryByRole('link', { name: fr.admin.printCards })).toBeNull()
    expect(screen.queryByRole('button', { name: fr.admin.rotateJoinCode })).toBeNull()
    expect(screen.getByRole('button', { name: new RegExp(fr.admin.book) })).toBeVisible()
  })

  it('says that photos still waiting are not in the album', async () => {
    renderHome({ status: 'closed', pendingCount: 2 })

    expect(
      await screen.findByText(new RegExp(fr.admin.afterPendingNotice.slice(0, 20))),
    ).toBeVisible()
    expect(screen.getByRole('link', { name: fr.admin.afterPendingAction })).toBeVisible()
  })

  it('keeps the whole join card while the evening is on', async () => {
    renderHome({ status: 'live', pendingCount: 2 })

    expect(await screen.findByRole('link', { name: fr.admin.printCards })).toBeVisible()
    expect(screen.queryByText(fr.admin.accessEndedHint)).toBeNull()
    expect(screen.queryByText(fr.admin.afterPendingAction)).toBeNull()
  })
})
