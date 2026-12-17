import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { EventRoutes } from '../testing/eventRoutes'
import { fr } from '../../../lib/i18n/fr'
import { FakeEventSource } from '../../../testing/fakeEventSource'
import { anEventDto, fakeApi, renderWithProviders } from '../../../testing/renderWithProviders'
import type { EventDto } from '../../../lib/api/dto'

const renderHome = (event: Partial<EventDto>) => {
  const api = fakeApi({ getEvent: vi.fn(async () => anEventDto(event)) })
  renderWithProviders(<EventRoutes />, { api, route: '/admin/events/camille-et-sacha' })
}

beforeEach(() => {
  FakeEventSource.reset()
  vi.stubGlobal('EventSource', FakeEventSource)
})
afterEach(() => vi.unstubAllGlobals())

describe('EventHomePage, starting the next evening from this one', () => {
  it('offers the owner a link to the new-event form that names this evening', async () => {
    renderHome({ role: 'owner', slug: 'camille-et-sacha' })

    const link = await screen.findByRole('link', { name: fr.admin.duplicate.link })
    expect(link).toHaveAttribute('href', '/admin/events/new?from=camille-et-sacha')
  })

  it('does not offer it to a moderator', async () => {
    renderHome({ role: 'moderator' })

    await screen.findByRole('heading', { level: 1 })
    expect(screen.queryByRole('link', { name: fr.admin.duplicate.link })).toBeNull()
  })
})
