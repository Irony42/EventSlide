import { afterEach, describe, expect, it, vi } from 'vitest'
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

/** A tablet: the menu's own fold (`max-width: 64rem`) matches. */
const stubTablet = () =>
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('max-width: 64rem'),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }))

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

// The invitations page folds the menu to its glyphs at every width.
describe('the name beside a glyph of the folded menu', () => {
  it('shows the entry’s name and its badge’s sentence when a mouse rests on it', async () => {
    renderAt('/invitations', { pendingCount: 3 })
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
    renderAt('/invitations')
    const home = within(await menu()).getByRole('link', { name: fr.eventMenu.home })
    await userEvent.hover(home)
    await screen.findByTestId('rail-label')

    await userEvent.unhover(home)

    await waitFor(() => expect(label()).toBeNull())
  })

  it('names the entry the keyboard reaches, and Escape hides it', async () => {
    renderAt('/invitations')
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
      route: '/admin/events/camille-et-sacha/invitations',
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
    renderAt('/invitations')
    const home = within(await menu()).getByRole('link', { name: fr.eventMenu.home })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })

    fireEvent.pointerOver(home, { pointerType: 'touch' })
    act(() => vi.advanceTimersByTime(1000))

    expect(label()).toBeNull()
  })

  it('leaves the browser’s own bubble out, so a glyph never gets two', async () => {
    renderAt('/invitations')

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
    renderAt('/guests')
    const home = within(await menu()).getByRole('link', { name: fr.eventMenu.home })

    act(() => home.focus())

    expect(label()).toBeNull()
  })
})
