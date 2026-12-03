import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { EventRoutes } from '../testing/eventRoutes'
import { FakeEventSource } from '../../../testing/fakeEventSource'
import { anEventDto, fakeApi, renderWithProviders } from '../../../testing/renderWithProviders'
import type { EventDto } from '../../../lib/api/dto'

const renderHome = (event: Partial<EventDto>) =>
  renderWithProviders(<EventRoutes />, {
    api: fakeApi({ getEvent: vi.fn(async () => anEventDto(event)) }),
    route: '/admin/events/camille-et-sacha',
  })

beforeEach(() => {
  FakeEventSource.reset()
  vi.stubGlobal('EventSource', FakeEventSource)
})
afterEach(() => vi.unstubAllGlobals())

describe('EventHomePage: the carton header (spec 42)', () => {
  it('says the day over the name when the start is known, and keeps the name as the title', async () => {
    renderHome({ startsAt: '2026-07-04T18:00:00.000Z' })

    const title = await screen.findByRole('heading', { level: 1 })
    expect(title).toHaveTextContent('Camille & Sacha')
    expect(document.getElementById('event-day')).toHaveTextContent(/2026/)
    expect(title.previousElementSibling).toBe(document.getElementById('event-day'))
  })

  it('draws no day when the host gave no start', async () => {
    renderHome({ startsAt: null })

    const title = await screen.findByRole('heading', { level: 1 })
    expect(title).toHaveTextContent('Camille & Sacha')
    expect(document.getElementById('event-day')).toBeNull()
  })
})
