import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PrintKitPage } from '../PrintKitPage'
import { fr } from '../../../lib/i18n/fr'
import {
  aMission,
  anEventDto,
  fakeApi,
  renderWithProviders,
} from '../../../testing/renderWithProviders'
import { flushPromises } from '../../../testing/flushPromises'

/**
 * Collections that draw the challenges on an object of their own (spec 52 §4): the Hôtel's door
 * hanger and the Jeux's goose board. What the host sees changes with the collection: the A6 / A5
 * choice gives way to a note, the board comes with its print reminder, and the sheet holds the
 * object (three hangers, or one board).
 */
const start = async (overrides: Parameters<typeof fakeApi>[0] = {}) => {
  const fake = fakeApi({
    ...overrides,
    getEvent: vi.fn(async () =>
      anEventDto({ slug: 'camille-et-sacha', name: 'Camille & Sacha', status: 'live' }),
    ),
    listMissions: vi.fn(async () => ({
      items: Array.from({ length: 4 }, (_, at) => aMission({ id: `m${at}`, prompt: `Défi ${at}` })),
    })),
  })
  renderWithProviders(<PrintKitPage />, {
    api: fake,
    route: '/admin/events/camille-et-sacha/print/table',
    path: '/admin/events/:slug/print/*',
  })
  await flushPromises()
  const user = userEvent.setup()
  const choose = async (name: string) => {
    await user.click(screen.getByRole('tab', { name: fr.admin.tablePanelCollection }))
    await user.click(screen.getByRole('button', { name: fr.admin.tableCollectionPreview(name) }))
  }
  const printPanel = async () => {
    await user.click(screen.getByRole('tab', { name: fr.admin.tablePanelObject }))
    await user.click(
      screen.getByRole('radio', { name: new RegExp(fr.admin.tableObjectNames.defis) }),
    )
    await user.click(screen.getByRole('tab', { name: fr.admin.tablePanelPrint }))
  }
  return { choose, printPanel, user }
}

afterEach(() => vi.restoreAllMocks())

describe('the challenges of the Hôtel collection', () => {
  it('are a door hanger: the A6 / A5 choice gives way to a note, and no board reminder', async () => {
    const { choose, printPanel } = await start()
    await choose(fr.admin.tableCollectionNames.hotel)
    await printPanel()
    expect(screen.getByText(fr.admin.tableDefisFixedDoor)).toBeVisible()
    expect(screen.queryByRole('radio', { name: fr.admin.tableDefisA6 })).toBeNull()
    expect(screen.queryByText(fr.admin.tableBoardReminder)).toBeNull()
  })

  it('print three door hangers on a sheet', async () => {
    const { choose, printPanel } = await start()
    await choose(fr.admin.tableCollectionNames.hotel)
    await printPanel()
    const sheet = document.querySelector('[data-sheet="defis"]') as HTMLElement
    expect(within(sheet).getAllByText(fr.printKit.tableKit.hotel.defisTitle)).toHaveLength(3)
  })
})

describe('the challenges of the Jeux collection', () => {
  it('are a goose board: the note and the « no margin, or 97 % » reminder are shown', async () => {
    const { choose, printPanel } = await start()
    await choose(fr.admin.tableCollectionNames.jeux)
    await printPanel()
    expect(screen.getByText(fr.admin.tableDefisFixedBoard)).toBeVisible()
    expect(screen.getByText(fr.admin.tableBoardReminder)).toBeVisible()
    expect(screen.queryByRole('radio', { name: fr.admin.tableDefisA6 })).toBeNull()
  })

  it('print one board on a sheet, with a square for each challenge', async () => {
    const { choose, printPanel } = await start()
    await choose(fr.admin.tableCollectionNames.jeux)
    await printPanel()
    const sheet = document.querySelector('[data-sheet="defis"]') as HTMLElement
    expect(within(sheet).getAllByText(fr.printKit.tableKit.jeux.boardTitle)).toHaveLength(1)
    for (let at = 0; at < 4; at += 1) expect(within(sheet).getByText(`Défi ${at}`)).toBeTruthy()
  })
})

describe('the Essentiel collection', () => {
  it('keeps the A6 / A5 choice', async () => {
    const { choose, printPanel } = await start()
    await choose(fr.admin.tableCollectionNames.essentiel)
    await printPanel()
    expect(screen.getByRole('radio', { name: fr.admin.tableDefisA6 })).toBeVisible()
  })
})

describe('the thumbnails of the Collection panel', () => {
  it('draw each collection in its own design, not the chosen one, so the host sees it before choosing', async () => {
    const { user } = await start()
    await user.click(screen.getByRole('tab', { name: fr.admin.tablePanelObject }))
    await user.click(
      screen.getByRole('radio', { name: new RegExp(fr.admin.tableObjectNames.defis) }),
    )
    await user.click(screen.getByRole('tab', { name: fr.admin.tablePanelCollection }))
    const thumb = (name: string) =>
      screen.getByRole('button', { name: fr.admin.tableCollectionPreview(name) })
    const names = fr.admin.tableCollectionNames
    const kit = fr.printKit.tableKit

    expect(within(thumb(names.essentiel)).getByText(kit.defisHeading)).toBeInTheDocument()
    expect(within(thumb(names.ligne)).getByText(kit.ligne.defisTitle)).toBeInTheDocument()
    expect(within(thumb(names.hotel)).getByText(kit.hotel.defisTitle)).toBeInTheDocument()
    expect(within(thumb(names.jeux)).getByText(kit.jeux.boardTitle)).toBeInTheDocument()
    for (const other of [names.ligne, names.hotel, names.jeux]) {
      expect(within(thumb(other)).queryByText(kit.defisHeading)).toBeNull()
    }
  })
})

describe('the place cards when nobody has said yes yet', () => {
  it('show an example card, never printed, and say how to add names', async () => {
    const { user } = await start()
    await user.click(screen.getByRole('tab', { name: fr.admin.tablePanelObject }))
    await user.click(
      screen.getByRole('radio', { name: new RegExp(fr.admin.tableObjectNames.places) }),
    )
    const note = screen.getByText(new RegExp(fr.admin.tablePlacesExampleNote.slice(0, 25)))
    expect(note).toBeVisible()
    const preview = screen.getByRole('region', { name: fr.admin.tableObjectPreview })
    const example = fr.printKit.tableKit.examplePerson.first
    expect(within(preview).getAllByText(new RegExp(example)).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: fr.admin.printKitPrint })).toBeDisabled()

    await user.click(within(note).getByRole('button', { name: fr.admin.tablePlacesAdd }))
    expect(screen.getByRole('tab', { name: fr.admin.tablePanelContent })).toHaveAttribute(
      'aria-selected',
      'true',
    )
  })
})

describe('the place cards when the replies could not be read', () => {
  it('show no example and do not claim nobody has said yes', async () => {
    const { user } = await start({
      rsvps: vi.fn(async () => {
        throw new Error('offline')
      }),
    })
    await user.click(screen.getByRole('tab', { name: fr.admin.tablePanelObject }))
    await user.click(
      screen.getByRole('radio', { name: new RegExp(fr.admin.tableObjectNames.places) }),
    )
    expect(screen.queryByText(new RegExp(fr.admin.tablePlacesExampleNote.slice(0, 25)))).toBeNull()
    const preview = screen.getByRole('region', { name: fr.admin.tableObjectPreview })
    expect(
      within(preview).queryByText(new RegExp(fr.printKit.tableKit.examplePerson.first)),
    ).toBeNull()
  })
})
