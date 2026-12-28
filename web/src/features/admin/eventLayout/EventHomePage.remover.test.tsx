import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { removeName } from '../../../testing/removeNames'
import { screen, within } from '@testing-library/react'
import { EventRoutes } from '../testing/eventRoutes'
import { fr } from '../../../lib/i18n/fr'
import { REVEAL_NOW_MS, aRevealBlock } from '../../../testing/revealFixtures'
import { FakeEventSource } from '../../../testing/fakeEventSource'
import {
  aModerationPhoto,
  anEventDto,
  eventSettings,
  fakeApi,
  renderWithProviders,
} from '../../../testing/renderWithProviders'
import type { EventDto } from '../../../lib/api/dto'

/** Where the "Retirer de l'écran" block of spec 39 is placed on the event's home page. */
const renderHome = (event: Partial<EventDto>) => {
  const api = fakeApi({
    getEvent: vi.fn(async () => anEventDto(event)),
    moderationQueue: vi.fn(async () => ({
      items: [aModerationPhoto({ id: 'a', status: 'published', authorName: 'Léa' })],
      pendingCount: 0,
      nextCursor: null,
    })),
  })
  renderWithProviders(<EventRoutes />, { api, route: '/admin/events/camille-et-sacha' })
  return api
}

const photoButton = () => screen.findByRole('button', { name: removeName('Léa') })

beforeEach(() => {
  // The reveal's hour is a fixed instant, and the page compares it with the clock.
  vi.useFakeTimers({ toFake: ['Date'], now: REVEAL_NOW_MS })
  FakeEventSource.reset()
  vi.stubGlobal('EventSource', FakeEventSource)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('EventHomePage: Retirer de l’écran', () => {
  it('is open in a live event that publishes by itself', async () => {
    renderHome({ status: 'live', settings: eventSettings({ moderation: 'auto' }) })
    expect(await photoButton()).toBeVisible()
    expect(screen.getByRole('region', { name: fr.removeFromScreen.title })).toBeVisible()
  })

  it('is folded to one line in a live event that moderates by hand', async () => {
    const api = renderHome({ status: 'live', settings: eventSettings({ moderation: 'manual' }) })
    const toggle = await screen.findByRole('button', {
      name: new RegExp(fr.removeFromScreen.title),
    })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('button', { name: removeName('Léa') })).toBeNull()
    expect(api.moderationQueue).not.toHaveBeenCalled()
  })

  it.each(['draft', 'closed', 'archived'] as const)('is absent in a %s event', async (status) => {
    renderHome({ status, settings: eventSettings({ moderation: 'auto' }) })
    await screen.findByRole('heading', { level: 1 })
    expect(screen.queryByText(fr.removeFromScreen.title)).toBeNull()
    expect(screen.queryByRole('button', { name: removeName('Léa') })).toBeNull()
  })

  it('speaks of the reveal for a disposable camera that has not been revealed', async () => {
    renderHome({
      status: 'live',
      settings: eventSettings({ moderation: 'auto' }),
      reveal: { ...aRevealBlock(), readyCount: 3 },
    })
    const region = await screen.findByRole('region', {
      name: fr.removeFromScreen.titleBeforeReveal,
    })
    expect(within(region).getByText(fr.removeFromScreen.hintBeforeReveal)).toBeVisible()
  })

  it('goes back to "on screen" once the evening is revealed', async () => {
    renderHome({
      status: 'live',
      settings: eventSettings({ moderation: 'auto' }),
      reveal: { ...aRevealBlock({ revealed: true }), readyCount: null },
    })
    expect(await screen.findByRole('region', { name: fr.removeFromScreen.title })).toBeVisible()
  })
})
