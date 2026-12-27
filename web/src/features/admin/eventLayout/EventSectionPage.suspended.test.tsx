import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { EventRoutes } from '../testing/eventRoutes'
import { fr } from '../../../lib/i18n/fr'
import { FakeEventSource } from '../../../testing/fakeEventSource'
import { anEventDto, fakeApi, renderWithProviders } from '../../../testing/renderWithProviders'

const renderAt = (path: string) =>
  renderWithProviders(<EventRoutes />, {
    api: fakeApi({
      getEvent: vi.fn(async () => anEventDto({ status: 'closed', suspended: true })),
    }),
    route: `/admin/events/camille-et-sacha/${path}`,
  })

beforeEach(() => {
  FakeEventSource.reset()
  vi.stubGlobal('EventSource', FakeEventSource)
})
afterEach(() => vi.unstubAllGlobals())

describe('a page of a suspended client’s event, reached by its address', () => {
  it('says the account is suspended, not that the page does not exist', async () => {
    renderAt('best-of')

    expect(await screen.findByText(fr.errors['client.suspended'])).toBeVisible()
    expect(screen.queryByText(fr.eventMenu.notHere)).toBeNull()
  })

  it('says it on a moment left with nothing to open', async () => {
    renderAt('after')

    expect(await screen.findByText(fr.errors['client.suspended'])).toBeVisible()
  })
})
