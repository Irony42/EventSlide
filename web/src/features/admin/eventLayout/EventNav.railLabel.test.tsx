import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
import {
  aPreparation,
  anEventDto,
  fakeApi,
  renderWithProviders,
} from '../../../testing/renderWithProviders'
import type { EventDto, PreparationItemDto } from '../../../lib/api/dto'
import { EventRoutes } from '../testing/eventRoutes'
import { RAIL_LABEL_DELAY_MS, RAIL_LABEL_WARM_MS, RAIL_QUERY } from './railLabelProps'
import navCss from './EventNav.module.css?raw'

const printDone: PreparationItemDto = {
  key: 'print',
  group: 'dayOf',
  state: 'done',
  doneAt: '2026-12-01T10:00:00.000Z',
  optional: false,
}
const appearanceToDo: PreparationItemDto = {
  key: 'appearance',
  group: 'essentials',
  state: 'todo',
  doneAt: null,
  optional: false,
}

const renderAt = (page: string, event: Partial<EventDto> = {}) =>
  renderWithProviders(<EventRoutes />, {
    api: fakeApi({ getEvent: vi.fn(async () => anEventDto(event)) }),
    route: '/admin/events/camille-et-sacha' + page,
  })

const menu = () => screen.findByRole('navigation', { name: fr.eventMenu.label })
const label = () => screen.queryByTestId('rail-label')

/** A tablet: the menu's own fold matches. */
const stubTablet = () =>
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === RAIL_QUERY,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }))

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

// Below 64rem the menu folds to its glyphs: a tablet's rail.
beforeEach(stubTablet)

describe('the name beside a glyph of the folded menu', () => {
  it('shows the entry’s name and its badge’s sentence when a mouse rests on it', async () => {
    renderAt('/guests', { pendingCount: 3 })
    const queue = within(await menu()).getByRole('link', {
      name: new RegExp(`^${fr.eventMenu.sections.moderation}`),
    })

    await userEvent.hover(queue)

    const shown = await screen.findByTestId('rail-label')
    expect(shown).toHaveTextContent(fr.eventMenu.sections.moderation)
    expect(shown).toHaveTextContent(fr.moderation.pending(3))
    expect(shown).toHaveAttribute('aria-hidden', 'true')
  })

  it('hides the name when the mouse leaves the menu', async () => {
    renderAt('/guests')
    const home = within(await menu()).getByRole('link', { name: fr.eventMenu.home })
    await userEvent.hover(home)
    await screen.findByTestId('rail-label')

    await userEvent.unhover(home)

    await waitFor(() => expect(label()).toBeNull())
  })

  it('names the entry the keyboard reaches, and Escape hides it', async () => {
    renderAt('/guests')
    const home = within(await menu()).getByRole('link', { name: fr.eventMenu.home })

    act(() => home.focus())
    expect(label()).toHaveTextContent(fr.eventMenu.home)

    await userEvent.keyboard('{Escape}')
    expect(label()).toBeNull()
  })

  it('says « fait » beside an entry whose line of the list is done, and the count beside the list', async () => {
    renderWithProviders(<EventRoutes />, {
      api: fakeApi({
        getEvent: vi.fn(async () => anEventDto({ status: 'draft' })),
        preparation: vi.fn(async () =>
          aPreparation({
            items: [printDone, appearanceToDo],
            nextKey: 'appearance',
            doneCount: 1,
            requiredCount: 2,
          }),
        ),
      }),
      route: '/admin/events/camille-et-sacha/guests',
    })
    const nav = await menu()
    const list = await within(nav).findByRole('link', {
      name: `${fr.eventMenu.moments.before}, ${fr.preparation.count(1, 2)}`,
    })

    act(() => list.focus())
    expect(label()).toHaveTextContent(`${fr.eventMenu.moments.before}${fr.preparation.count(1, 2)}`)

    act(() =>
      within(nav)
        .getByRole('link', { name: new RegExp(`^${fr.eventMenu.sections.print}`) })
        .focus(),
    )
    expect(label()).toHaveTextContent(`${fr.eventMenu.sections.print}${fr.eventMenu.prepared}`)
  })

  it('gives a finger nothing: a tap opens the page', async () => {
    renderAt('/guests')
    const home = within(await menu()).getByRole('link', { name: fr.eventMenu.home })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })

    fireEvent.pointerOver(home, { pointerType: 'touch' })
    act(() => vi.advanceTimersByTime(1000))

    expect(label()).toBeNull()
  })

  it('leaves the browser’s own bubble out, so a glyph never gets two', async () => {
    renderAt('/guests')

    const links = within(await menu()).getAllByRole('link')
    expect(links.length).toBeGreaterThan(5)
    for (const link of links) expect(link).not.toHaveAttribute('title')
  })

  it('names the glyphs of a tablet’s rail too, where the menu folds for want of width', async () => {
    stubTablet()
    renderAt('/guests')
    const home = within(await menu()).getByRole('link', { name: fr.eventMenu.home })

    act(() => home.focus())

    expect(label()).toHaveTextContent(fr.eventMenu.home)
  })

  it('shows nothing beside a menu whose names are showing', async () => {
    vi.unstubAllGlobals()
    renderAt('/guests')
    const home = within(await menu()).getByRole('link', { name: fr.eventMenu.home })

    act(() => home.focus())

    expect(label()).toBeNull()
  })

  it('folds on the same width as the stylesheet that hides the names', () => {
    expect(navCss).toContain(`@media ${RAIL_QUERY} {`)
  })
})

describe('the timing of the name under a mouse', () => {
  /** The folded menu's home and guests entries, with the fake clock started. */
  const twoEntries = async () => {
    renderAt('/guests')
    const nav = await menu()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    return {
      nav,
      home: within(nav).getByRole('link', { name: fr.eventMenu.home }),
      guests: within(nav).getByRole('link', { name: fr.eventMenu.sections.guests }),
    }
  }
  const rest = (ms: number) => act(() => vi.advanceTimersByTime(ms))

  it('waits a quarter of a second before naming a glyph', async () => {
    const { home } = await twoEntries()

    fireEvent.pointerOver(home, { pointerType: 'mouse' })
    rest(RAIL_LABEL_DELAY_MS - 1)
    expect(label()).toBeNull()

    rest(1)
    expect(label()).toHaveTextContent(fr.eventMenu.home)
  })

  it('does not start the wait again when the mouse moves within the same entry', async () => {
    const { home } = await twoEntries()

    fireEvent.pointerOver(home, { pointerType: 'mouse' })
    rest(RAIL_LABEL_DELAY_MS - 50)
    fireEvent.pointerOver(home.querySelector('svg') ?? home, { pointerType: 'mouse' })
    rest(50)

    expect(label()).toHaveTextContent(fr.eventMenu.home)
  })

  it('names the next glyph at once while sliding down the rail, and waits again after a pause', async () => {
    const { home, guests } = await twoEntries()
    fireEvent.pointerOver(home, { pointerType: 'mouse' })
    rest(RAIL_LABEL_DELAY_MS)

    fireEvent.pointerOut(home, { relatedTarget: document.body })
    expect(label()).toBeNull()
    fireEvent.pointerOver(guests, { pointerType: 'mouse' })
    expect(label()).toHaveTextContent(fr.eventMenu.sections.guests)

    fireEvent.pointerOut(guests, { relatedTarget: document.body })
    rest(RAIL_LABEL_WARM_MS)
    fireEvent.pointerOver(home, { pointerType: 'mouse' })
    expect(label()).toBeNull()
  })

  it('hides the name under a mouse when the rail scrolls', async () => {
    const { nav, home } = await twoEntries()
    fireEvent.pointerOver(home, { pointerType: 'mouse' })
    rest(RAIL_LABEL_DELAY_MS)

    fireEvent.scroll(nav)

    expect(label()).toBeNull()
  })

  it('keeps the keyboard’s name when the rail scrolls the entry into view', async () => {
    const { nav, home } = await twoEntries()
    act(() => home.focus())

    fireEvent.scroll(nav)

    expect(label()).toHaveTextContent(fr.eventMenu.home)
  })

  it('names nothing for the focus a tap leaves on the link', async () => {
    const { home } = await twoEntries()

    fireEvent.pointerDown(home, { pointerType: 'touch' })
    act(() => home.focus())
    rest(1000)

    expect(label()).toBeNull()
  })
})
