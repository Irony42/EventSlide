import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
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
import { PEOPLE_PAGE } from './PlacesPanel'

/**
 * The panels of the Table screen one by one: the collection, the colour, the print settings, the
 * list of name cards and the menu's editing buttons. What each does is read on the screen the host
 * sees: a setting that does nothing, or a list that cannot be reached, is a defect.
 */
const ROUTE = '/admin/events/camille-et-sacha/print/table'

const replies = (count: number, withMeals = true) =>
  vi.fn(async () => ({
    rsvpForm: aRsvpSettings({
      enabled: true,
      state: 'open',
      form: {
        ...aRsvpSettings().form,
        meals: withMeals
          ? { enabled: true, options: ['Volaille', 'Végétarien'] }
          : { enabled: false, options: [] },
      },
    }),
    rsvps: Array.from({ length: count }, (_, at) =>
      anRsvp({
        id: `d1000000-0000-4000-8000-${String(at).padStart(12, '0')}`,
        name: `Invité ${at}`,
        answer: 'yes',
        adults: 1,
        kids: 0,
      }),
    ),
    stats: anRsvpStats(),
    unseen: 0,
    rsvpDigest: false,
  }))

const start = async (rsvps = replies(3), missions = 3) => {
  const fake = fakeApi({
    getEvent: vi.fn(async () =>
      anEventDto({ slug: 'camille-et-sacha', name: 'Camille & Sacha', status: 'live' }),
    ),
    listMissions: vi.fn(async () => ({
      items: Array.from({ length: missions }, (_, at) =>
        aMission({ id: `m${at}`, prompt: `Défi ${at}` }),
      ),
    })),
    rsvps,
  })
  renderWithProviders(<PrintKitPage />, {
    api: fake,
    route: ROUTE,
    path: '/admin/events/:slug/print/*',
  })
  await flushPromises()
  const user = userEvent.setup()
  const go = async (panel: string, object?: string) => {
    if (object !== undefined) {
      await user.click(screen.getByRole('tab', { name: fr.admin.tablePanelObject }))
      await user.click(screen.getByRole('radio', { name: new RegExp(object) }))
    }
    await user.click(screen.getByRole('tab', { name: panel }))
  }
  return { fake, user, go }
}

afterEach(() => vi.restoreAllMocks())

describe('the collection and colour panels', () => {
  it('shows the collection with a preview and keeps it chosen', async () => {
    const { user, go } = await start()
    await go(fr.admin.tablePanelCollection)
    const button = screen.getByRole('button', {
      name: fr.admin.tableCollectionPreview(fr.admin.tableCollectionNames.essentiel),
    })
    await user.click(button)
    expect(button).toHaveAttribute('aria-pressed', 'true')
  })

  it('moves the colour between the design’s, the evening’s, a swatch and a free pick', async () => {
    const { user, go } = await start()
    await go(fr.admin.tablePanelColour)
    const own = screen.getByRole('radio', { name: fr.admin.tableCollectionColour })
    expect(own).toBeChecked()
    await user.click(screen.getByRole('radio', { name: fr.admin.printKitColourEvent }))
    expect(screen.getByRole('radio', { name: fr.admin.printKitColourEvent })).toBeChecked()
    const swatches = screen
      .getAllByRole('radio')
      .filter((radio) => !['printKitColourEvent'].includes(radio.getAttribute('aria-label') ?? ''))
    await user.click(swatches[2] as HTMLElement)
    expect(swatches[2]).toBeChecked()
    fireEvent.change(screen.getByLabelText(fr.admin.printKitColourCustom), {
      target: { value: '#123456' },
    })
    expect(screen.getByLabelText(fr.admin.printKitColourCustom)).toHaveValue('#123456')
    await user.click(own)
    expect(own).toBeChecked()
  })
})

describe('the print panel', () => {
  it('offers the A5 format and suggests it above eight challenges', async () => {
    const { user, go } = await start(replies(1), 9)
    await go(fr.admin.tablePanelPrint, fr.admin.tableObjectNames.defis)
    expect(screen.getByText(fr.admin.tableDefisSuggestA5)).toBeVisible()
    await user.click(screen.getByRole('radio', { name: fr.admin.tableDefisA5 }))
    expect(screen.getByRole('radio', { name: fr.admin.tableDefisA5 })).toBeChecked()
    expect(screen.queryByText(fr.admin.tableDefisSuggestA5)).toBeNull()
  })

  it('splits the name cards into batches of 300 and prints the chosen one', async () => {
    const { user, go } = await start(replies(320, false), 1)
    await go(fr.admin.tablePanelPrint, fr.admin.tableObjectNames.places)
    const second = screen.getByRole('radio', { name: fr.admin.tablePlacesBatchRange(301, 320) })
    await user.click(second)
    expect(second).toBeChecked()
  })
})

describe('the list of name cards', () => {
  it('adds pasted names, leaves one out, gives a table, switches the name form and clears all', async () => {
    const { user, go } = await start(replies(3))
    await go(fr.admin.tablePanelContent, fr.admin.tableObjectNames.places)
    expect(await screen.findByText('Invité 0')).toBeVisible()

    await user.type(screen.getByLabelText(fr.admin.tablePlacesAdd), 'Léo Martin{Enter}Zoé')
    await user.click(screen.getByRole('button', { name: fr.admin.tablePlacesAddButton }))
    expect(screen.getByText('Léo Martin')).toBeVisible()

    await user.click(screen.getByRole('checkbox', { name: fr.admin.tablePlacesSkip('Invité 1') }))
    expect(
      screen.getByRole('checkbox', { name: fr.admin.tablePlacesSkip('Invité 1') }),
    ).not.toBeChecked()
    await user.type(screen.getByLabelText(fr.admin.tablePlacesTableOf('Invité 0')), '4')
    expect(screen.getByLabelText(fr.admin.tablePlacesTableOf('Invité 0'))).toHaveValue('4')

    await user.click(screen.getByRole('radio', { name: fr.admin.tablePlacesNameFull }))
    expect(screen.getByRole('radio', { name: fr.admin.tablePlacesNameFull })).toBeChecked()
    await user.click(screen.getByRole('radio', { name: fr.admin.tablePlacesNameFirst }))
    await user.click(screen.getByRole('checkbox', { name: fr.admin.tablePlacesMealOnBack }))

    await user.click(screen.getByRole('button', { name: fr.admin.tablePlacesClear }))
    expect(screen.queryByText('Léo Martin')).toBeNull()
  })

  it('pages a long list by fifties', async () => {
    const { user, go } = await start(replies(PEOPLE_PAGE + 5, false))
    await go(fr.admin.tablePanelContent, fr.admin.tableObjectNames.places)
    expect(await screen.findByText('Invité 0')).toBeVisible()
    expect(screen.getAllByRole('checkbox')).toHaveLength(PEOPLE_PAGE)
    await user.click(screen.getByRole('button', { name: fr.admin.tablePlacesMore(5) }))
    expect(screen.getAllByRole('checkbox')).toHaveLength(PEOPLE_PAGE + 5)
  })

  it('says why there is nothing to list when nobody has answered', async () => {
    const { go } = await start(replies(0, false))
    await go(fr.admin.tablePanelContent, fr.admin.tableObjectNames.places)
    expect(await screen.findByText(new RegExp(fr.admin.tablePlacesNone))).toBeVisible()
  })

  it('says so when the replies cannot be read', async () => {
    const { go } = await start(
      vi.fn(async () => {
        throw new Error('down')
      }),
    )
    await go(fr.admin.tablePanelContent, fr.admin.tableObjectNames.places)
    expect(await screen.findByText(new RegExp(fr.admin.tablePlacesFailed))).toBeVisible()
  })
})

describe('the menu editor', () => {
  it('adds and removes dishes and courses, and takes the form’s dishes', async () => {
    const { user, go } = await start(replies(1))
    await go(fr.admin.tablePanelContent, fr.admin.tableObjectNames.menu)
    await user.click(await screen.findByRole('button', { name: fr.admin.tableMenuAddCourse }))
    await user.type(screen.getByRole('textbox', { name: fr.admin.tableMenuDish(1) }), 'Soupe')
    await user.click(screen.getByRole('button', { name: fr.admin.tableMenuAddDish }))
    expect(screen.getAllByRole('textbox', { name: /Plat \d/ })).toHaveLength(2)
    await user.click(screen.getByRole('button', { name: fr.admin.tableMenuRemoveDish(1, 2) }))
    expect(screen.getAllByRole('textbox', { name: /Plat \d/ })).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: fr.admin.tableMenuFromForm }))
    expect(screen.getByDisplayValue('Volaille')).toBeVisible()
    await user.click(screen.getByRole('button', { name: fr.admin.tableMenuRemoveCourse(1) }))
    await user.click(screen.getByRole('checkbox', { name: fr.admin.tableMenuShowOnInvite }))
    expect(screen.getByRole('checkbox', { name: fr.admin.tableMenuShowOnInvite })).not.toBeChecked()
  })
})
