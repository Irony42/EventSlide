import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PrintKitPage } from '../PrintKitPage'
import { PlacesPanel } from './PlacesPanel'
import { DEFAULT_PEOPLE_SETTINGS } from './tablePeople'
import { isTablePanel, tablePanelAfterKey } from './tablePanels'
import { fr } from '../../../lib/i18n/fr'
import {
  aGuestInviteHost,
  aMission,
  anEventDto,
  fakeApi,
  renderWithProviders,
} from '../../../testing/renderWithProviders'
import { flushPromises } from '../../../testing/flushPromises'

afterEach(() => vi.restoreAllMocks())

const panel = (overrides: Partial<Parameters<typeof PlacesPanel>[0]>) =>
  renderWithProviders(
    <PlacesPanel
      canManage
      pending={false}
      error={null}
      erased={false}
      listed={[]}
      settings={DEFAULT_PEOPLE_SETTINGS}
      onSettings={() => undefined}
      hasMeals={false}
      onClear={() => undefined}
      {...overrides}
    />,
  )

describe('the name cards panel in each of its states', () => {
  it('is for the host only', () => {
    panel({ canManage: false })
    expect(screen.getByText(fr.admin.tablePlacesHostOnly)).toBeVisible()
  })

  it('says it cannot read the replies', () => {
    panel({ error: 'Panne' })
    expect(screen.getByRole('alert')).toHaveTextContent('Panne')
  })

  it('waits for the replies without drawing a list', () => {
    panel({ pending: true })
    expect(screen.queryByRole('checkbox')).toBeNull()
  })

  it('says the replies were erased when there is nobody to list', () => {
    panel({ erased: true })
    expect(screen.getByText(new RegExp(fr.admin.tablePlacesNoneErased))).toBeVisible()
  })
})

describe('the panels’ keyboard order', () => {
  it('goes round with the arrows and to the ends with Home and End', () => {
    expect(tablePanelAfterKey('print', 'ArrowDown')).toBe('object')
    expect(tablePanelAfterKey('object', 'ArrowUp')).toBe('print')
    expect(tablePanelAfterKey('collection', 'ArrowRight')).toBe('content')
    expect(tablePanelAfterKey('collection', 'ArrowLeft')).toBe('object')
    expect(tablePanelAfterKey('content', 'Home')).toBe('object')
    expect(tablePanelAfterKey('content', 'End')).toBe('print')
    expect(tablePanelAfterKey('content', 'a')).toBeNull()
    expect(isTablePanel('colour')).toBe(true)
    expect(isTablePanel('nope')).toBe(false)
  })
})

describe('the Table screen’s rail and toolbar', () => {
  const start = async () => {
    renderWithProviders(<PrintKitPage />, {
      api: fakeApi({
        getEvent: vi.fn(async () => anEventDto({ slug: 'fete', name: 'Fête', status: 'live' })),
        listMissions: vi.fn(async () => ({ items: [aMission()] })),
      }),
      route: '/admin/events/fete/print/table',
      path: '/admin/events/:slug/print/*',
    })
    await flushPromises()
  }

  it('moves between the entries with the arrow keys', async () => {
    await start()
    const user = userEvent.setup()
    screen.getByRole('tab', { name: fr.admin.tablePanelObject }).focus()
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('tab', { name: fr.admin.tablePanelCollection })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    await user.keyboard('{End}')
    expect(screen.getByRole('tab', { name: fr.admin.tablePanelPrint })).toHaveFocus()
    await user.keyboard('{Home}')
    expect(screen.getByRole('tab', { name: fr.admin.tablePanelObject })).toHaveFocus()
    await user.keyboard('x')
    expect(screen.getByRole('tab', { name: fr.admin.tablePanelObject })).toHaveAttribute(
      'aria-selected',
      'true',
    )
  })

  it('lays the toolbar out for a phone', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: query.includes('max-width'),
          media: query,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
        }) as unknown as MediaQueryList,
    )
    await start()
    expect(screen.getByRole('button', { name: fr.admin.printKitPrint })).toBeVisible()
    expect(screen.getByRole('button', { name: fr.admin.printViewSheet })).toBeVisible()
  })

  it('says a menu could not be saved, and points to the invitation when it is off', async () => {
    renderWithProviders(<PrintKitPage />, {
      api: fakeApi({
        getEvent: vi.fn(async () => anEventDto({ slug: 'fete', name: 'Fête', status: 'live' })),
        saveEventMenu: vi.fn(async () => {
          throw new Error('down')
        }),
      }),
      route: '/admin/events/fete/print/table?object=menu',
      path: '/admin/events/:slug/print/*',
    })
    await flushPromises()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: fr.admin.tableMenuAddCourse }))
    await user.type(screen.getByRole('textbox', { name: fr.admin.tableMenuDish(1) }), 'Soupe')
    await user.click(screen.getByRole('button', { name: fr.admin.tableMenuSave }))
    expect(await screen.findByRole('alert')).toBeVisible()
    expect(screen.getByRole('link', { name: fr.admin.tableMenuInviteLink })).toHaveAttribute(
      'href',
      '/admin/events/fete/invitations',
    )
  })

  it('says the invitation shows the menu when it is on, with no link to switch it on', async () => {
    renderWithProviders(<PrintKitPage />, {
      api: fakeApi({
        getEvent: vi.fn(async () => anEventDto({ slug: 'fete', name: 'Fête', status: 'live' })),
        guestInvite: vi.fn(async () => ({ guestInvite: aGuestInviteHost({ enabled: true }) })),
      }),
      route: '/admin/events/fete/print/table?object=menu',
      path: '/admin/events/:slug/print/*',
    })
    await flushPromises()
    expect(await screen.findByText(fr.admin.tableMenuInviteOn)).toBeVisible()
    expect(screen.queryByRole('link', { name: fr.admin.tableMenuInviteLink })).toBeNull()
  })

  it('lists the challenges with a way to edit them for a host, and without one for a moderator', async () => {
    const make = (role: 'owner' | 'moderator') =>
      fakeApi({
        getEvent: vi.fn(async () =>
          anEventDto({ slug: 'fete', name: 'Fête', status: 'live', role }),
        ),
        listMissions: vi.fn(async () => ({ items: [aMission({ prompt: 'Un selfie' })] })),
      })
    const open = async (role: 'owner' | 'moderator') => {
      const view = renderWithProviders(<PrintKitPage />, {
        api: make(role),
        route: '/admin/events/fete/print/table',
        path: '/admin/events/:slug/print/*',
      })
      await flushPromises()
      await userEvent.setup().click(screen.getByRole('tab', { name: fr.admin.tablePanelContent }))
      return view
    }
    const host = await open('owner')
    expect(screen.getAllByText('Un selfie').length).toBeGreaterThan(0)
    expect(screen.getByRole('link', { name: fr.admin.tableMissionsEdit })).toBeVisible()
    host.unmount()
    await open('moderator')
    expect(screen.getAllByText('Un selfie').length).toBeGreaterThan(0)
    expect(screen.queryByRole('link', { name: fr.admin.tableMissionsEdit })).toBeNull()
  })
})
