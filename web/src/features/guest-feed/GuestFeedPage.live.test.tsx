import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { GuestFeedPage } from './GuestFeedPage'
import { rememberGuestSession } from '../../lib/guestSession'
import { fr } from '../../lib/i18n/fr'
import { deferred } from '../../testing/deferred'
import { FakeEventSource } from '../../testing/fakeEventSource'
import { useFakeDevice, type FakeDevice } from '../../testing/fakeDevice'
import {
  aPrivacyNoticeState,
  aPublicEvent,
  aWallItem,
  aWallResponse,
  fakeApi,
  renderWithProviders,
} from '../../testing/renderWithProviders'
import type { Api } from '../../lib/api/client'
import type { WallItemDto, WallResponse } from '../../lib/api/dto'
import { installDialogStub } from '../../testing/dialogStub'

installDialogStub()

/**
 * The guest's feed while it is live (ADR 0026): a signal makes the wall be read again, and what the
 * new answer changes under the thumb is decided by where the guest is. The reconciler's own rules
 * are `liveFeed.test.ts`'s and the hooks' are theirs; this is what the screen makes of them.
 */

const SLUG = 'camille-et-sacha'

const photo = (id: string): WallItemDto =>
  aWallItem({
    id,
    thumbUrl: `/api/events/${SLUG}/photos/${id}/thumb`,
    caption: `Photo ${id}`,
    authorName: 'Julie',
  })

interface Evening {
  items: WallItemDto[]
  overrides: Partial<WallResponse>
}

const serving = (evening: Evening) => {
  const wall = vi.fn(async () => aWallResponse({ items: [...evening.items], ...evening.overrides }))
  const api: Api = fakeApi({ wall, myPhotos: vi.fn(async () => ({ items: [] })) })
  return { api, wall }
}

const renderFeed = (api: Api) =>
  renderWithProviders(<GuestFeedPage />, {
    api,
    route: `/e/${SLUG}/photos`,
    path: '/e/:slug/photos',
  })

const scrollTo = (y: number): void => {
  act(() => {
    Object.defineProperty(window, 'scrollY', { value: y, configurable: true })
    window.dispatchEvent(new Event('scroll'))
  })
}

/** A frame of the guests' channel, and the debounce that follows it. */
const signal = async (): Promise<void> => {
  act(() => FakeEventSource.latest().emitSignal('feed.changed'))
  await act(() => vi.advanceTimersByTimeAsync(600))
}

/** The save buttons, by their visible word (their accessible name carries the photograph too). */
const saveButtons = (): HTMLElement[] =>
  screen.queryAllByRole('button').filter((node) => node.textContent === fr.feed.download)

const photosOnScreen = (): string[] =>
  screen.queryAllByRole('img').map((img) => img.getAttribute('src') ?? '')

let scrollSpy: ReturnType<typeof vi.fn>
let device: FakeDevice

beforeEach(() => {
  rememberGuestSession({
    event: aPublicEvent(),
    displayName: 'Léa',
    privacyNotice: aPrivacyNoticeState(),
  })
  // A phone that can save, so the buttons under the cards are on screen.
  device = useFakeDevice({ kind: 'android' })
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.stubGlobal('EventSource', FakeEventSource)
  FakeEventSource.reset()
  scrollSpy = vi.fn()
  window.scrollTo = scrollSpy as unknown as typeof window.scrollTo
})

afterEach(() => {
  device.restore()
  scrollTo(0)
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the live feed page', () => {
  it('a photo approved while the guest is at the top appears without a click', async () => {
    const evening: Evening = { items: [photo('a')], overrides: {} }
    const { api } = serving(evening)
    renderFeed(api)
    await screen.findAllByRole('img')
    act(() => FakeEventSource.latest().emitOpen())

    evening.items = [photo('b'), photo('a')]
    await signal()

    await waitFor(() => expect(photosOnScreen()).toHaveLength(2))
    expect(screen.queryByRole('button', { name: /nouvelle/ })).toBeNull()
  })

  it('the pill says N from the read, and tapping it scrolls to the top and adopts', async () => {
    const evening: Evening = { items: [photo('a')], overrides: {} }
    const { api } = serving(evening)
    renderFeed(api)
    await screen.findAllByRole('img')
    act(() => FakeEventSource.latest().emitOpen())
    scrollTo(900)

    evening.items = [photo('c'), photo('b'), photo('a')]
    // three frames, two photographs: the pill counts the photographs
    await signal()
    await signal()
    await signal()

    const pill = await screen.findByRole('button', { name: fr.feed.newPhotosShow(2) })
    expect(pill).toHaveTextContent(fr.feed.newPhotos(2))
    expect(photosOnScreen()).toHaveLength(1)

    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(pill)

    await waitFor(() => expect(photosOnScreen()).toHaveLength(3))
    expect(scrollSpy).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' })
    expect(screen.queryByRole('button', { name: fr.feed.newPhotosShow(2) })).toBeNull()
  })

  it('the pill is announced politely and focus lands on the first card', async () => {
    const evening: Evening = { items: [photo('a')], overrides: {} }
    const { api } = serving(evening)
    const view = renderFeed(api)
    await screen.findAllByRole('img')
    act(() => FakeEventSource.latest().emitOpen())
    scrollTo(900)
    evening.items = [photo('b'), photo('a')]
    await signal()

    const pill = await screen.findByRole('button', { name: fr.feed.newPhotosShow(1) })
    expect(pill.closest('[aria-live]')?.getAttribute('aria-live')).toBe('polite')

    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(pill)

    const cards = view.container.querySelectorAll('ul > li')
    await waitFor(() => expect(cards[0]).toHaveFocus())
  })

  it('shows no pill while the evening is held, and the reveal fills the feed without one', async () => {
    const evening: Evening = { items: [], overrides: {} }
    const { api } = serving(evening)
    renderFeed(api)
    await screen.findByText(fr.feed.empty)
    act(() => FakeEventSource.latest().emitOpen())
    scrollTo(900)

    evening.items = [photo('b'), photo('a')]
    await signal()

    await waitFor(() => expect(photosOnScreen()).toHaveLength(2))
    expect(screen.queryByRole('button', { name: /nouvelle/ })).toBeNull()
  })

  it('a retired card shows no image, no reaction bar and no save button', async () => {
    const evening: Evening = { items: [photo('b'), photo('a')], overrides: {} }
    const { api } = serving(evening)
    const view = renderFeed(api)
    await screen.findAllByRole('img')
    act(() => FakeEventSource.latest().emitOpen())
    scrollTo(900)
    const before = view.container.querySelectorAll('ul > li')
    expect(within(before[0] as HTMLElement).getAllByRole('button').length).toBeGreaterThan(0)

    evening.items = [photo('a')]
    await signal()

    await screen.findByText(fr.feed.retired)
    const cards = view.container.querySelectorAll('ul > li')
    expect(cards).toHaveLength(2)
    const retired = cards[0] as HTMLElement
    expect(retired.querySelector('img[src]')).toBeNull()
    expect(within(retired).queryAllByRole('button')).toHaveLength(0)
    expect(retired).not.toHaveTextContent('Photo b')
    expect(within(retired).getByRole('img', { name: fr.feed.retiredHint })).toBeVisible()
    // the other card is untouched
    expect(within(cards[1] as HTMLElement).getAllByRole('button').length).toBeGreaterThan(0)
  })

  it('a removal at the top simply drops the card', async () => {
    const evening: Evening = { items: [photo('b'), photo('a')], overrides: {} }
    const { api } = serving(evening)
    renderFeed(api)
    await screen.findAllByRole('img')
    act(() => FakeEventSource.latest().emitOpen())

    evening.items = [photo('a')]
    await signal()

    await waitFor(() => expect(photosOnScreen()).toHaveLength(1))
    expect(screen.queryByText(fr.feed.retired)).toBeNull()
  })

  it('the save switch and the reactions take effect at once while the rows are held', async () => {
    const evening: Evening = {
      items: [photo('a')],
      overrides: { guestSaveEnabled: true, reactionsEnabled: true },
    }
    const { api } = serving(evening)
    renderFeed(api)
    await screen.findAllByRole('img')
    act(() => FakeEventSource.latest().emitOpen())
    scrollTo(900)
    await waitFor(() => expect(saveButtons()).toHaveLength(1))

    evening.items = [photo('b'), photo('a')]
    evening.overrides = { guestSaveEnabled: false, reactionsEnabled: false }
    await signal()

    await waitFor(() => expect(saveButtons()).toHaveLength(0))
    // held back: the new photograph is a pill, not a card
    expect(photosOnScreen()).toHaveLength(1)
    expect(await screen.findByRole('button', { name: fr.feed.newPhotosShow(1) })).toBeVisible()
  })

  it('"Actualiser" still works and adopts the answer whatever the scroll', async () => {
    const evening: Evening = { items: [photo('a')], overrides: {} }
    const { api, wall } = serving(evening)
    renderFeed(api)
    await screen.findAllByRole('img')
    scrollTo(900)

    evening.items = [photo('b'), photo('a')]
    await userEvent
      .setup({ advanceTimers: vi.advanceTimersByTime })
      .click(screen.getByRole('button', { name: fr.feed.refresh }))

    await waitFor(() => expect(photosOnScreen()).toHaveLength(2))
    expect(wall).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('button', { name: /nouvelle/ })).toBeNull()
  })

  it('reads never overlap: signals during a read make one more read, not several', async () => {
    const evening: Evening = { items: [photo('a')], overrides: {} }
    const slow = deferred<WallResponse>()
    let calls = 0
    let inFlight = 0
    let maxInFlight = 0
    const api = fakeApi({
      wall: vi.fn(async () => {
        calls += 1
        inFlight += 1
        maxInFlight = Math.max(maxInFlight, inFlight)
        try {
          if (calls === 2) return await slow.promise
          return aWallResponse({ items: [...evening.items] })
        } finally {
          inFlight -= 1
        }
      }),
      myPhotos: vi.fn(async () => ({ items: [] })),
    })
    renderFeed(api)
    await screen.findAllByRole('img')
    act(() => FakeEventSource.latest().emitOpen())

    await signal() // the second read starts and hangs
    await signal()
    await signal()
    expect(calls).toBe(2)

    await act(async () => {
      slow.resolve(aWallResponse({ items: [...evening.items] }))
    })
    await act(() => vi.advanceTimersByTimeAsync(1_000))

    expect(maxInFlight).toBe(1)
    expect(calls).toBe(3)
  })
})
