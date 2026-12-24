import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PrintKitPage } from '../PrintKitPage'
import { fr } from '../../../lib/i18n/fr'
import {
  aMission,
  anEventDto,
  fakeApi,
  renderWithProviders,
} from '../../../testing/renderWithProviders'
import { installLoadingFonts, removeFonts } from '../../../testing/fakeFonts'
import { flushPromises } from '../../../testing/flushPromises'

/** The print flow of the Table screen: reload first, then the browser's dialog; nothing on failure. */
const render = (
  overrides: Record<string, unknown> = {},
  status: 'live' | 'draft' | 'closed' = 'live',
  route = '/admin/events/fete/print/table',
) => {
  const fake = fakeApi({
    getEvent: vi.fn(async () => anEventDto({ slug: 'fete', name: 'Fête', status })),
    listMissions: vi.fn(async () => ({ items: [aMission({ prompt: 'Un selfie' })] })),
    ...overrides,
  })
  renderWithProviders(<PrintKitPage />, { api: fake, route, path: '/admin/events/:slug/print/*' })
  return fake
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  removeFonts()
})

describe('printing from the Table screen', () => {
  it('reads everything again, then opens the browser’s dialog', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined)
    const fake = render()
    await flushPromises()
    const reads = (fake.listMissions as ReturnType<typeof vi.fn>).mock.calls.length
    await userEvent.setup().click(screen.getByRole('button', { name: fr.admin.printKitPrint }))
    await waitFor(() => expect(print).toHaveBeenCalledTimes(1))
    expect((fake.listMissions as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThan(reads)
  })

  it('waits for the faces of the sheet: a stand-in face would cut its texts', async () => {
    vi.useFakeTimers()
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined)
    const fonts = installLoadingFonts()
    render()
    await flushPromises()
    fireEvent.click(screen.getByRole('button', { name: fr.admin.printKitPrint }))
    // The reload first, then the moment the screen leaves before its dialog.
    await flushPromises()
    await act(() => vi.advanceTimersByTimeAsync(1_000))
    expect(print).not.toHaveBeenCalled()

    fonts.arrive()
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(print).toHaveBeenCalledTimes(1)
  })

  it('ticks the checklist’s print line for a draft event', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined)
    const fake = render({}, 'draft')
    await flushPromises()
    await userEvent.setup().click(screen.getByRole('button', { name: fr.admin.printKitPrint }))
    await waitFor(() => expect(fake.acknowledgePreparation).toHaveBeenCalledWith('fete', 'print'))
    // The dialog opens a moment later: let it, so it does not land in the next test.
    await waitFor(() => expect(print).toHaveBeenCalled())
  })

  it('prints nothing when the reload of the challenges fails, and says so', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined)
    let calls = 0
    const fake = render({
      listMissions: vi.fn(async () => {
        calls += 1
        if (calls > 1) throw new Error('down')
        return { items: [aMission({ prompt: 'Un selfie' })] }
      }),
    })
    await flushPromises()
    await userEvent.setup().click(screen.getByRole('button', { name: fr.admin.printKitPrint }))
    await flushPromises()
    expect(print).not.toHaveBeenCalled()
    expect(fake.listMissions).toHaveBeenCalledTimes(2)
    expect(await screen.findByRole('alert')).toBeVisible()
  })

  it('says the evening is closed, or still a draft', async () => {
    render({}, 'closed')
    await flushPromises()
    expect(screen.getByText(fr.admin.printKitClosed)).toBeVisible()
  })

  it('says it cannot read the event', async () => {
    render({
      getEvent: vi.fn(async () => {
        throw new Error('down')
      }),
    })
    await flushPromises()
    expect(await screen.findByRole('button', { name: fr.app.retry })).toBeVisible()
  })

  it('opens on the menu when the invitation editor sends the host there', async () => {
    render({}, 'live', '/admin/events/fete/print/table?object=menu')
    await flushPromises()
    expect(await screen.findByRole('button', { name: fr.admin.tableMenuAddCourse })).toBeVisible()
  })

  it('changes the language of the paper and the view', async () => {
    render()
    await flushPromises()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: fr.admin.printViewSheet }))
    await user.selectOptions(screen.getByRole('combobox'), 'de')
    expect(screen.getByRole('combobox')).toHaveValue('de')
  })

  it('offers two prints when the browser has no named pages and the service mixes orientations', async () => {
    const supports = vi.spyOn(CSS, 'supports').mockReturnValue(false)
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined)
    render()
    await flushPromises()
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: fr.admin.tablePanelObject }))
    await user.click(
      screen.getByRole('radio', { name: new RegExp(fr.admin.tableObjectNames.service) }),
    )
    await user.click(await screen.findByRole('button', { name: fr.admin.tableSplitLandscape }))
    await waitFor(() => expect(print).toHaveBeenCalled())
    supports.mockRestore()
  })
})
