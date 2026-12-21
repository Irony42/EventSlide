import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PrintKitPage } from './PrintKitPage'
import { fr } from '../../lib/i18n/fr'
import { anEventDto, fakeApi, renderWithProviders } from '../../testing/renderWithProviders'
import { flushPromises } from '../../testing/flushPromises'

const api = () =>
  fakeApi({
    getEvent: vi.fn(async () =>
      anEventDto({ slug: 'camille-et-sacha', name: 'Camille & Sacha', status: 'live' }),
    ),
  })

// Both addresses go through the one page, as the router mounts it on two routes.
const renderAt = (route: string) =>
  renderWithProviders(<PrintKitPage />, {
    api: api(),
    route,
    path: '/admin/events/:slug/print/*',
  })

const nav = () => screen.getByRole('navigation', { name: fr.admin.printNavLabel })

afterEach(() => vi.restoreAllMocks())

describe('the top navigation of the printing page', () => {
  it('links the workshop and the table, and marks the workshop on its own address', async () => {
    renderAt('/admin/events/camille-et-sacha/print')
    await flushPromises()
    const links = within(nav()).getAllByRole('link')
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/admin/events/camille-et-sacha/print',
      '/admin/events/camille-et-sacha/print/table',
    ])
    expect(links[0]).toHaveAttribute('aria-current', 'page')
    expect(links[1]).not.toHaveAttribute('aria-current')
  })

  it('shows the workshop, with its one tablist, on the workshop address', async () => {
    renderAt('/admin/events/camille-et-sacha/print')
    await flushPromises()
    expect(screen.getByRole('heading', { level: 1, name: fr.admin.printKitTitle })).toBeVisible()
    expect(screen.getAllByRole('tablist')).toHaveLength(1)
    expect(within(nav()).queryByRole('tab')).toBeNull()
  })

  it('shows the Table screen, with the table marked, on the table address', async () => {
    renderAt('/admin/events/camille-et-sacha/print/table')
    await flushPromises()
    const links = within(nav()).getAllByRole('link')
    expect(links[0]).not.toHaveAttribute('aria-current')
    expect(links[1]).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('tablist', { name: fr.admin.tablePanelLabel })).toBeVisible()
    expect(screen.getAllByRole('tablist')).toHaveLength(1)
  })

  it('goes from one screen to the other through the links', async () => {
    const user = userEvent.setup()
    renderAt('/admin/events/camille-et-sacha/print')
    await flushPromises()
    await user.click(
      within(nav()).getByRole('link', { name: new RegExp(`^${fr.admin.printNavTable}`) }),
    )
    expect(await screen.findByRole('tablist', { name: fr.admin.tablePanelLabel })).toBeVisible()
    await user.click(within(nav()).getByRole('link', { name: fr.admin.printKitTitle }))
    expect(screen.getAllByRole('tablist')).toHaveLength(1)
    expect(screen.queryByRole('tablist', { name: fr.admin.tablePanelLabel })).toBeNull()
  })
})
