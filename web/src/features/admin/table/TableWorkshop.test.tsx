import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PrintKitPage } from '../PrintKitPage'
import { fr } from '../../../lib/i18n/fr'
import {
  aMission,
  anEventDto,
  anRsvp,
  anRsvpStats,
  aRsvpSettings,
  fakeApi,
  renderWithProviders,
} from '../../../testing/renderWithProviders'
import { flushPromises } from '../../../testing/flushPromises'

/**
 * The Table screen (spec 52), through the printing page that mounts it: who may reach what, which
 * routes are asked, what the form's meals feed, and when printing is held back.
 */
const ROUTE = '/admin/events/camille-et-sacha/print/table'

const api = (overrides: Record<string, unknown> = {}, role: 'owner' | 'moderator' = 'owner') =>
  fakeApi({
    getEvent: vi.fn(async () =>
      anEventDto({ slug: 'camille-et-sacha', name: 'Camille & Sacha', status: 'live', role }),
    ),
    listMissions: vi.fn(async () => ({ items: [aMission({ prompt: 'Un selfie' })] })),
    ...overrides,
  })

const renderTable = (fake: ReturnType<typeof api>) =>
  renderWithProviders(<PrintKitPage />, {
    api: fake,
    route: ROUTE,
    path: '/admin/events/:slug/print/*',
  })

afterEach(() => vi.restoreAllMocks())

const open = async (name: string) => {
  const user = userEvent.setup()
  await user.click(screen.getByRole('tab', { name }))
  return user
}

describe('the Table screen', () => {
  it('prints the whole name of an event, up to the 80 characters a name may hold', async () => {
    const name = 'Noces de Marie-Charlotte de La Rochefoucauld & Jean-Christophe Vandenbroek 💍'
    renderTable(
      api({
        getEvent: vi.fn(async () =>
          anEventDto({ slug: 'camille-et-sacha', name, status: 'live', role: 'owner' }),
        ),
      }),
    )
    await flushPromises()

    const printed = [...document.querySelectorAll('[data-print-card] [data-text]')]
    expect(printed.some((text) => text.textContent === name)).toBe(true)
  })

  it('lists the five entries and every object to a host', async () => {
    renderTable(api())
    await flushPromises()
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      fr.admin.tablePanelObject,
      fr.admin.tablePanelCollection,
      fr.admin.tablePanelContent,
      fr.admin.tablePanelColour,
      fr.admin.tablePanelPrint,
    ])
    expect(
      screen.getAllByRole('radio').map((radio) => radio.closest('label')?.textContent),
    ).toEqual([
      expect.stringContaining(fr.admin.tableObjectNames.service),
      expect.stringContaining(fr.admin.tableObjectNames.defis),
      expect.stringContaining(fr.admin.tableObjectNames.cartes),
      expect.stringContaining(fr.admin.tableObjectNames.menu),
      expect.stringContaining(fr.admin.tableObjectNames.places),
    ])
  })

  it('gives a moderator the challenges and their cards only, and never asks for the replies or the menu', async () => {
    const fake = api({}, 'moderator')
    renderTable(fake)
    await flushPromises()
    const names = screen
      .getAllByRole('radio')
      .map((radio) => radio.closest('label')?.textContent ?? '')
    expect(names).toHaveLength(2)
    expect(names[0]).toContain(fr.admin.tableObjectNames.defis)
    expect(names[1]).toContain(fr.admin.tableObjectNames.cartes)
    expect(fake.rsvps).not.toHaveBeenCalled()
    expect(fake.getEventMenu).not.toHaveBeenCalled()
    expect(fake.guestInvite).not.toHaveBeenCalled()
  })

  it('asks a host for the challenges, the replies and the menu, and never marks the replies seen', async () => {
    const fake = api()
    renderTable(fake)
    await flushPromises()
    expect(fake.listMissions).toHaveBeenCalled()
    expect(fake.rsvps).toHaveBeenCalled()
    expect(fake.getEventMenu).toHaveBeenCalled()
    expect(
      Object.keys(fake).some(
        (key) =>
          key === 'markRsvpsSeen' &&
          vi.isMockFunction(fake[key as keyof typeof fake]) &&
          (fake[key as keyof typeof fake] as ReturnType<typeof vi.fn>).mock.calls.length > 0,
      ),
    ).toBe(false)
  })

  it('offers the form’s meals to the menu, and keeps them out of the saved menu until saved', async () => {
    const fake = api({
      rsvps: vi.fn(async () => ({
        rsvpForm: aRsvpSettings({
          enabled: true,
          state: 'open',
          form: {
            ...aRsvpSettings().form,
            meals: { enabled: true, options: ['Volaille', 'Végétarien'] },
          },
        }),
        rsvps: [],
        stats: anRsvpStats(),
        unseen: 0,
        rsvpDigest: false,
      })),
    })
    renderTable(fake)
    await flushPromises()
    const user = await open(fr.admin.tablePanelObject)
    await user.click(
      screen.getByRole('radio', { name: new RegExp(fr.admin.tableObjectNames.menu) }),
    )
    await user.click(screen.getByRole('tab', { name: fr.admin.tablePanelContent }))
    await user.click(await screen.findByRole('button', { name: fr.admin.tableMenuFromForm }))
    expect(screen.getByDisplayValue('Volaille')).toBeVisible()
    expect(screen.getByDisplayValue('Végétarien')).toBeVisible()
    expect(fake.saveEventMenu).not.toHaveBeenCalled()
  })

  it('holds printing back while the menu has unsaved changes, and releases it once saved', async () => {
    const fake = api()
    renderTable(fake)
    await flushPromises()
    const user = await open(fr.admin.tablePanelObject)
    await user.click(
      screen.getByRole('radio', { name: new RegExp(fr.admin.tableObjectNames.menu) }),
    )
    await user.click(screen.getByRole('tab', { name: fr.admin.tablePanelContent }))
    await user.click(await screen.findByRole('button', { name: fr.admin.tableMenuAddCourse }))
    await user.type(screen.getByLabelText(fr.admin.tableMenuDish(1)), 'Velouté')
    expect(screen.getByText(fr.admin.tableMenuSaveFirst)).toBeVisible()
    expect(screen.getByRole('button', { name: fr.admin.printKitPrint })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: fr.admin.tableMenuSave }))
    await waitFor(() => expect(fake.saveEventMenu).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByText(fr.admin.tableMenuSaveFirst)).toBeNull())
    expect(screen.getByRole('button', { name: fr.admin.printKitPrint })).toBeEnabled()
  })

  it('shows the example challenge when the host has none, and a name card list from the replies', async () => {
    const fake = api({
      listMissions: vi.fn(async () => ({ items: [] })),
      rsvps: vi.fn(async () => ({
        rsvpForm: aRsvpSettings({ enabled: true, state: 'open' }),
        rsvps: [anRsvp({ name: 'Claire Dupont', answer: 'yes', adults: 1, kids: 0 })],
        stats: anRsvpStats(),
        unseen: 0,
        rsvpDigest: false,
      })),
    })
    renderTable(fake)
    await flushPromises()
    const user = await open(fr.admin.tablePanelObject)
    await user.click(
      screen.getByRole('radio', { name: new RegExp(fr.admin.tableObjectNames.defis) }),
    )
    expect(screen.getByText(fr.admin.tableMissionsExample)).toBeVisible()
    await user.click(
      screen.getByRole('radio', { name: new RegExp(fr.admin.tableObjectNames.places) }),
    )
    await user.click(screen.getByRole('tab', { name: fr.admin.tablePanelContent }))
    expect(await screen.findByText('Claire Dupont')).toBeVisible()
  })

  it('has nothing to print for the challenges sheet when the host has no challenge', async () => {
    renderTable(api({ listMissions: vi.fn(async () => ({ items: [] })) }))
    await flushPromises()
    const user = await open(fr.admin.tablePanelObject)
    await user.click(
      screen.getByRole('radio', { name: new RegExp(fr.admin.tableObjectNames.defis) }),
    )
    expect(screen.getByRole('button', { name: fr.admin.printKitPrint })).toBeDisabled()
  })
})

describe('the Table screen of a suspended client', () => {
  it('says the account is suspended, asks for nothing it would be refused and offers no retry', async () => {
    const fake = api({
      getEvent: vi.fn(async () =>
        anEventDto({ slug: 'camille-et-sacha', status: 'live', suspended: true, role: 'owner' }),
      ),
    })
    renderTable(fake)

    expect(await screen.findByText(fr.errors['client.suspended'])).toBeVisible()
    await flushPromises()
    expect(screen.queryByRole('button', { name: fr.app.retry })).toBeNull()
    expect(screen.queryByRole('button', { name: fr.admin.printKitPrint })).toBeNull()
    expect(fake.rsvps).not.toHaveBeenCalled()
    expect(fake.getEventMenu).not.toHaveBeenCalled()
  })
})
