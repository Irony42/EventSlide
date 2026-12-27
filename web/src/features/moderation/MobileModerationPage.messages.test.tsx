import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MobileModerationPage } from './MobileModerationPage'
import {
  anEventDto,
  eventSettings,
  fakeApi,
  renderWithProviders,
} from '../../testing/renderWithProviders'
import { fr } from '../../lib/i18n/fr'
import type { Api } from '../../lib/api/client'
import type { GuestbookQueueItemDto, ModerationDecision } from '../../lib/api/dto'
import { FakeEventSource } from '../../testing/fakeEventSource'
import { QUIET_VOICE_BOOK } from '../../testing/guestbookVoiceFixtures'

/** The messages tab of the phone console (spec 15). */
const SLUG = 'camille-et-sacha'
/** jsdom measures the card at zero, so the commit distance is its 56 px floor. */
const FAR = 120

const aMessage = (overrides: Partial<GuestbookQueueItemDto> = {}): GuestbookQueueItemDto => ({
  id: 'm1',
  text: 'Bravo les mariés',
  authorName: 'Léa',
  status: 'pending',
  createdAt: '2026-11-04T20:00:00.000Z',
  allowedDecisions: ['publish', 'reject'],
  voice: null,
  ...overrides,
})

const TARGET = { publish: 'published', reject: 'rejected', hide: 'hidden' } as const

/** A server that remembers: a decided message stays decided on the next reading. */
const apiWith = (
  items: readonly GuestbookQueueItemDto[],
  settings: Parameters<typeof eventSettings>[0] = {},
): Api => {
  let book = [...items]
  return fakeApi({
    getEvent: vi.fn(async () => anEventDto({ settings: eventSettings(settings) })),
    guestbookQueue: vi.fn(async (_slug, _signal, query) => ({
      items:
        query?.status === undefined || query.status === 'all'
          ? book
          : book.filter((m) => m.status === query.status),
      pendingCount: book.filter((m) => m.status === 'pending').length,
      ...QUIET_VOICE_BOOK,
    })),
    decideGuestbookEntry: vi.fn(async (_slug: string, id: string, decision: ModerationDecision) => {
      book = book.map((m) =>
        m.id === id ? { ...m, status: TARGET[decision], allowedDecisions: [] } : m,
      )
    }),
  })
}

const renderPhone = (api: Api) =>
  renderWithProviders(<MobileModerationPage onSwitchView={vi.fn()} />, {
    api,
    route: `/admin/events/${SLUG}/moderation?vue=messages`,
    path: '/admin/events/:slug/moderation',
  })

const card = (): HTMLElement => screen.getByTestId('mobile-moderation-card')

const drag = (dx: number, dy: number): void => {
  const target = card()
  fireEvent.pointerDown(target, {
    pointerId: 1,
    button: 0,
    isPrimary: true,
    clientX: 0,
    clientY: 0,
  })
  fireEvent.pointerMove(target, { pointerId: 1, clientX: dx / 2, clientY: dy / 2 })
  fireEvent.pointerMove(target, { pointerId: 1, clientX: dx, clientY: dy })
  fireEvent.pointerUp(target, { pointerId: 1, clientX: dx, clientY: dy })
}

describe('MobileModerationPage, messages tab', () => {
  it('lists the whole book of an archived event, with nothing to decide (spec 54)', async () => {
    FakeEventSource.reset()
    vi.stubGlobal('EventSource', FakeEventSource)
    const book = [
      aMessage({ id: 'm1', status: 'published', allowedDecisions: [] }),
      aMessage({ id: 'm2', text: 'Trop tard', status: 'rejected', allowedDecisions: [] }),
    ]
    const api = apiWith(book)
    vi.mocked(api.getEvent).mockResolvedValue(
      anEventDto({ status: 'archived', settings: eventSettings({ allowGuestbook: true }) }),
    )

    renderPhone(api)

    const list = await screen.findByRole('list', { name: fr.moderation.messagesListLabel })
    expect(within(list).getByText('Trop tard')).toBeVisible()
    expect(within(list).getByText('Bravo les mariés')).toBeVisible()
    expect(screen.queryByRole('button', { name: fr.moderation.reject })).toBeNull()
    expect(screen.queryByRole('button', { name: fr.moderation.publish })).toBeNull()
    vi.unstubAllGlobals()
  })

  beforeEach(() => {
    FakeEventSource.reset()
    vi.stubGlobal('EventSource', FakeEventSource)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('offers no messages tab when the event has no guestbook', async () => {
    const api = apiWith([aMessage()], { allowGuestbook: false })
    renderPhone(api)

    await screen.findByRole('heading', { name: fr.moderation.empty })
    expect(screen.queryByRole('tab')).toBeNull()
    expect(api.guestbookQueue).not.toHaveBeenCalled()
  })

  it('opens one stream for photos and messages together', async () => {
    renderPhone(apiWith([aMessage()]))

    await screen.findByTestId('mobile-moderation-card')
    expect(FakeEventSource.instances).toHaveLength(1)
  })

  it('reads the messages again when the stream reopens after a drop', async () => {
    const api = apiWith([aMessage()])
    renderPhone(api)
    await screen.findByTestId('mobile-moderation-card')
    const stream = () => FakeEventSource.latest('the console')
    act(() => stream().emitDrop())
    const reads = (api.guestbookQueue as ReturnType<typeof vi.fn>).mock.calls.length

    act(() => stream().emitOpen())

    await waitFor(() =>
      expect((api.guestbookQueue as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThan(
        reads,
      ),
    )
  })

  it('shows a message written between the first read and the stream opening', async () => {
    // A fresh stream replays nothing: nobody told the phone about it. The first message gets
    // decided elsewhere meanwhile, so the new one is the one in hand.
    const first = aMessage()
    const late = aMessage({ id: 'm2', text: 'Arrivé en retard' })
    const api = apiWith([first])
    // The page reads the book twice (the cards, and the wall's list): the change comes at the open.
    let published = false
    vi.mocked(api.guestbookQueue).mockImplementation(async () =>
      published
        ? {
            items: [{ ...first, status: 'published', allowedDecisions: [] }, late],
            pendingCount: 1,
            ...QUIET_VOICE_BOOK,
          }
        : { items: [first], pendingCount: 1, ...QUIET_VOICE_BOOK },
    )
    renderPhone(api)
    await screen.findAllByText('Bravo les mariés')
    const reads = vi.mocked(api.guestbookQueue).mock.calls.length
    published = true

    act(() => FakeEventSource.latest('the console').emitOpen())

    expect(await screen.findByText('Arrivé en retard')).toBeInTheDocument()
    // Both readers of the book (the cards and the wall's list) read once more, no more.
    await waitFor(() => expect(api.guestbookQueue).toHaveBeenCalledTimes(reads + 2))
  })

  it('shows the message in the card and publishes it from the real button', async () => {
    const api = apiWith([aMessage()])
    renderPhone(api)
    await screen.findByTestId('mobile-moderation-card')

    expect(within(card()).getByText('Bravo les mariés')).toBeInTheDocument()
    await userEvent.click(
      screen.getByRole('button', { name: fr.moderation.publishMessageOf('Léa') }),
    )

    expect(api.decideGuestbookEntry).toHaveBeenCalledWith(SLUG, 'm1', 'publish')
  })

  it('publishes a message swiped to the right and refuses one swiped to the left', async () => {
    const api = apiWith([aMessage(), aMessage({ id: 'm2', text: 'Merci' })])
    renderPhone(api)
    await screen.findByTestId('mobile-moderation-card')

    drag(FAR, 0)
    await waitFor(() =>
      expect(api.decideGuestbookEntry).toHaveBeenCalledWith(SLUG, 'm1', 'publish'),
    )
    await screen.findByText('Merci')
    drag(-FAR, 0)
    await waitFor(() => expect(api.decideGuestbookEntry).toHaveBeenCalledWith(SLUG, 'm2', 'reject'))
  })

  it('decides nothing when a long text is scrolled vertically', async () => {
    const api = apiWith([aMessage({ text: 'long '.repeat(100) })])
    renderPhone(api)
    await screen.findByTestId('mobile-moderation-card')

    drag(4, 160)

    expect(api.decideGuestbookEntry).not.toHaveBeenCalled()
  })

  it('undoes the last message decision with the undo button, as a hide', async () => {
    const api = apiWith([aMessage()])
    renderPhone(api)
    await screen.findByTestId('mobile-moderation-card')

    await userEvent.click(
      screen.getByRole('button', { name: fr.moderation.publishMessageOf('Léa') }),
    )
    const undo = screen.getByRole('button', { name: fr.mobileModeration.undoLast })
    await waitFor(() => expect(undo).toBeEnabled())
    await userEvent.click(undo)

    await waitFor(() =>
      expect(api.decideGuestbookEntry).toHaveBeenLastCalledWith(SLUG, 'm1', 'hide'),
    )
  })

  it('takes a message published automatically off the wall from the latest-messages strip', async () => {
    const onWall = aMessage({
      id: 'm9',
      text: 'Un mot déjà à l’écran',
      status: 'published',
      allowedDecisions: ['hide', 'reject'],
    })
    const api = apiWith([onWall], { moderation: 'auto' })
    renderPhone(api)

    await userEvent.click(
      await screen.findByRole('button', { name: fr.moderation.readMessageOf('Léa') }),
    )
    await userEvent.click(
      await screen.findByRole('button', { name: fr.moderation.hidePhoto('Léa') }),
    )

    expect(api.decideGuestbookEntry).toHaveBeenCalledWith(SLUG, 'm9', 'hide')
  })

  it('names the strip after what was published, not the screen, when messages stay off the wall', async () => {
    const published = aMessage({ id: 'm9', status: 'published', allowedDecisions: ['hide'] })
    const api = apiWith([published], { moderation: 'auto', guestbookOnWall: false })
    renderPhone(api)

    expect(
      await screen.findByRole('heading', { name: fr.moderation.publishedMessagesTitle }),
    ).toBeVisible()
    expect(screen.queryByText(fr.moderation.onScreenMessagesTitle)).toBeNull()
    await userEvent.click(
      await screen.findByRole('button', { name: fr.moderation.readMessageOf('Léa') }),
    )
    await userEvent.click(
      await screen.findByRole('button', { name: fr.guestbookHost.removeFromBookOf('Léa') }),
    )

    expect(api.decideGuestbookEntry).toHaveBeenCalledWith(SLUG, 'm9', 'hide')
  })
})

describe('MobileModerationPage, the archived book of an event that keeps messages off the wall', () => {
  beforeEach(() => {
    FakeEventSource.reset()
    vi.stubGlobal('EventSource', FakeEventSource)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('speaks of no screen', async () => {
    const api = fakeApi({
      getEvent: vi.fn(async () =>
        anEventDto({
          status: 'archived',
          settings: eventSettings({ guestbookOnWall: false }),
        }),
      ),
      guestbookQueue: vi.fn(async () => ({
        items: [aMessage({ status: 'published', allowedDecisions: [] })],
        pendingCount: 0,
        ...QUIET_VOICE_BOOK,
      })),
    })
    renderPhone(api)

    expect(await screen.findByText(fr.guestbook.statusPublishedNotOnWall)).toBeVisible()
  })
})
