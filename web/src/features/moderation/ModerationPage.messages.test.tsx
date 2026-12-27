import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ModerationPage } from './ModerationPage'
import { SIGNAL_DEBOUNCE_MS } from './hooks/useGuestbookModeration'
import {
  aModerationPhoto,
  anEventDto,
  eventSettings,
  fakeApi,
  renderWithProviders,
} from '../../testing/renderWithProviders'
import { fr } from '../../lib/i18n/fr'
import type { Api } from '../../lib/api/client'
import type { EventDto, GuestbookQueueItemDto } from '../../lib/api/dto'
import { FakeEventSource } from '../../testing/fakeEventSource'
import { QUIET_VOICE_BOOK } from '../../testing/guestbookVoiceFixtures'

/** The messages tab of the console (spec 15), from the host's side of the laptop. */
const emitSignal = (type: string): void => {
  act(() => {
    FakeEventSource.latest('the console').emitSignal(type)
  })
}

const SLUG = 'camille-et-sacha'
const CREATED = '2026-11-04T20:00:00.000Z'

const aMessage = (overrides: Partial<GuestbookQueueItemDto> = {}): GuestbookQueueItemDto => ({
  id: 'm1',
  text: 'Bravo les mariés',
  authorName: 'Léa',
  status: 'pending',
  createdAt: CREATED,
  allowedDecisions: ['publish', 'reject'],
  voice: null,
  ...overrides,
})

const eventWith = (
  settings: Parameters<typeof eventSettings>[0] = {},
  overrides: Partial<EventDto> = {},
): EventDto => anEventDto({ settings: eventSettings(settings), ...overrides })

const apiWith = (
  items: readonly GuestbookQueueItemDto[],
  event: EventDto = eventWith(),
  overrides: Partial<Api> = {},
): Api =>
  fakeApi({
    getEvent: vi.fn(async () => event),
    guestbookQueue: vi.fn(async (_slug, _signal, query) => ({
      items: query?.status === 'pending' ? items.filter((m) => m.status === 'pending') : items,
      pendingCount: items.filter((m) => m.status === 'pending').length,
      ...QUIET_VOICE_BOOK,
    })),
    ...overrides,
  })

const renderConsole = (api: Api, search = '') =>
  renderWithProviders(<ModerationPage onSwitchView={vi.fn()} />, {
    api,
    route: `/admin/events/${SLUG}/moderation${search}`,
    path: '/admin/events/:slug/moderation',
  })

const openMessages = async (): Promise<void> => {
  await userEvent.click(await screen.findByRole('tab', { name: /^Messages/ }))
}

describe('ModerationPage, messages tab', () => {
  beforeEach(() => {
    FakeEventSource.reset()
    vi.stubGlobal('EventSource', FakeEventSource)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('offers no messages tab and reads no guestbook when the event has none', async () => {
    const api = apiWith([], eventWith({ allowGuestbook: false }))
    renderConsole(api)

    await waitFor(() => expect(api.getEvent).toHaveBeenCalled())
    await screen.findByText(fr.moderation.empty)
    expect(screen.queryByRole('tab')).toBeNull()
    expect(api.guestbookQueue).not.toHaveBeenCalled()
  })

  it('speaks of messages, not photos, when a filter shows none', async () => {
    renderConsole(apiWith([]), '?vue=messages')

    await screen.findByRole('heading', { name: fr.moderation.messagesEmpty })

    await userEvent.click(screen.getByRole('button', { name: fr.moderation.filterRejected }))

    expect(await screen.findByText(fr.moderation.messagesEmptyFiltered)).toBeInTheDocument()
    expect(screen.getByText(fr.moderation.messagesEmptyFilteredHint)).toBeInTheDocument()
    expect(screen.queryByText(fr.moderation.emptyFiltered)).toBeNull()
  })

  it('opens one stream for the whole console, photos and messages', async () => {
    renderConsole(apiWith([aMessage()]))

    await screen.findByRole('tab', { name: /^Messages/ })
    expect(FakeEventSource.instances).toHaveLength(1)
  })

  it('shows the pending count on the messages tab while photos are shown, and says it', async () => {
    renderConsole(apiWith([aMessage(), aMessage({ id: 'm2' })]))

    const tab = await screen.findByRole('tab', { name: fr.moderation.tabCounted('Messages', 2) })
    expect(tab).toHaveAttribute('aria-selected', 'false')
    expect(await screen.findByText(fr.moderation.messagesPendingAnnounce(2))).toBeInTheDocument()
  })

  it('opens on the messages from the ?vue=messages link', async () => {
    renderConsole(apiWith([aMessage()]), '?vue=messages')

    expect(await screen.findByText('Bravo les mariés')).toBeInTheDocument()
  })

  it('shows the published messages when the link finds nothing waiting (spec 54)', async () => {
    renderConsole(
      apiWith([aMessage({ status: 'published', allowedDecisions: ['hide'] })]),
      '?vue=messages',
    )

    expect(await screen.findByText('Bravo les mariés')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: fr.moderation.filterAll })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('stays on the waiting messages when the link finds some (spec 54)', async () => {
    renderConsole(apiWith([aMessage()]), '?vue=messages')

    await screen.findByText('Bravo les mariés')
    expect(screen.getByRole('button', { name: fr.moderation.filterPending })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('promises no new message on an archived event with an empty book', async () => {
    renderConsole(apiWith([], eventWith({}, { status: 'archived' })), '?vue=messages')

    const title = await screen.findByRole('heading', { name: fr.moderation.messagesEmpty })

    expect(title.parentElement).not.toHaveTextContent('automatiquement')
  })

  it('keeps the empty list on screen when the selected filter is pressed again', async () => {
    renderConsole(apiWith([]))
    await openMessages()
    await screen.findByRole('heading', { name: fr.moderation.messagesEmpty })

    await userEvent.click(screen.getByRole('button', { name: fr.moderation.filterPending }))

    expect(screen.getByRole('heading', { name: fr.moderation.messagesEmpty })).toBeVisible()
  })

  it('shows the whole book of an archived event, read only (spec 54)', async () => {
    renderConsole(
      apiWith(
        [
          aMessage({ id: 'waiting', text: 'En attente encore' }),
          aMessage({ status: 'rejected', allowedDecisions: ['publish'] }),
        ],
        eventWith({}, { status: 'archived' }),
      ),
      '?vue=messages',
    )

    expect(await screen.findByText('Bravo les mariés')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: fr.moderation.filterAll })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('reads a message in full as text: 500 characters, line breaks, no HTML, not translated', async () => {
    const long =
      Array.from({ length: 9 }, () => 'x'.repeat(50)).join('\n') + '<img src=x onerror=alert(1)>'
    renderConsole(apiWith([aMessage({ text: long })]))
    await openMessages()

    const text = await screen.findByText(
      (_, node) => node?.textContent === long && node.tagName === 'P',
    )
    expect(text).toHaveAttribute('translate', 'no')
    expect(text.querySelector('img')).toBeNull()
  })

  describe('the id the operator’s take-down asks for', () => {
    const id = '8c15178b-99c3-4f9a-a799-1602f91850ef'
    const cardWith = async (status: 'published' | 'pending') => {
      const messages = apiWith([aMessage({ id, status })])
      renderConsole(messages, '?vue=messages')
      await screen.findByText(
        status === 'pending' ? 'Bravo les mariés' : fr.moderation.messagesEmpty,
      )
      const filters = within(screen.getByRole('tabpanel'))
      await userEvent.click(filters.getByRole('button', { name: fr.moderation.filterAll }))
      const card = (await screen.findByText('Bravo les mariés')).closest('li') as HTMLElement
      return within(card)
    }
    const copyName = new RegExp(fr.guestbookHost.copyId)

    it('is copied from a published message, without being written on it', async () => {
      const user = userEvent.setup()
      const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
      await user.click((await cardWith('published')).getByRole('button', { name: copyName }))
      expect(write).toHaveBeenCalledWith(id)
      expect(await screen.findByText(fr.guestbookHost.idCopied)).toBeVisible()
      expect(document.body.textContent).not.toContain(id)
    })

    it('is spelled out when the browser refuses the copy', async () => {
      const user = userEvent.setup()
      vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('refused'))
      await user.click((await cardWith('published')).getByRole('button', { name: copyName }))
      expect(await screen.findByText(fr.guestbookHost.copyFailed(id))).toBeVisible()
    })

    it('is not offered on a message the room has not seen', async () => {
      expect((await cardWith('pending')).queryByRole('button', { name: copyName })).toBeNull()
    })
  })

  it('writes no technical id on a message card', async () => {
    renderConsole(
      apiWith([aMessage({ id: '8c15178b-99c3-4f9a-a799-1602f91850ef' })]),
      '?vue=messages',
    )

    const card = (await screen.findByText('Bravo les mariés')).closest('li')
    expect(card?.textContent).not.toContain('8c15178b')
    for (const button of within(card as HTMLElement).getAllByRole('button')) {
      expect(button.getAttribute('aria-label') ?? '').not.toContain('8c15178b')
    }
  })

  it('offers the decisions the server allows and nothing else', async () => {
    renderConsole(
      apiWith([aMessage({ status: 'rejected', allowedDecisions: ['publish'] })], eventWith(), {}),
      '?vue=messages',
    )
    await screen.findByText('Bravo les mariés')
    const filters = screen.getByRole('tabpanel')
    await userEvent.click(within(filters).getByRole('button', { name: fr.moderation.filterAll }))

    const card = (await screen.findByText('Bravo les mariés')).closest('li') as HTMLElement
    expect(within(card).getAllByRole('button', { name: /Publier/ })).toHaveLength(1)
    expect(within(card).queryByRole('button', { name: /Refuser/ })).toBeNull()
  })

  it('publishes the focused message with P and moves the focus on', async () => {
    const api = apiWith([aMessage(), aMessage({ id: 'm2', text: 'Merci !' })])
    renderConsole(api, '?vue=messages')
    await screen.findByText('Bravo les mariés')

    await userEvent.keyboard('j')
    await userEvent.keyboard('p')

    expect(api.decideGuestbookEntry).toHaveBeenCalledWith(SLUG, 'm1', 'publish')
    expect(await screen.findByText(fr.moderation.messagePublished('Léa'))).toBeInTheDocument()
  })

  it('undoes the last decision of the messages tab with Z', async () => {
    const api = apiWith([aMessage()])
    renderConsole(api, '?vue=messages')
    await screen.findByText('Bravo les mariés')

    await userEvent.keyboard('jp')
    await waitFor(() => expect(api.decideGuestbookEntry).toHaveBeenCalledTimes(1))
    await userEvent.keyboard('z')

    await waitFor(() =>
      expect(api.decideGuestbookEntry).toHaveBeenLastCalledWith(SLUG, 'm1', 'hide'),
    )
  })

  it('does not decide photos ticked on the other tab when P is pressed on messages', async () => {
    const photo = aModerationPhoto({ id: 'photo-1', authorName: 'Sacha' })
    const api = apiWith([aMessage()], eventWith(), {
      moderationQueue: vi.fn(async () => ({ items: [photo], pendingCount: 1, nextCursor: null })),
    })
    renderConsole(api)
    await userEvent.click(await screen.findByRole('checkbox'))

    await openMessages()
    await userEvent.keyboard('jp')

    expect(api.moderate).not.toHaveBeenCalled()
    expect(api.moderateBulk).not.toHaveBeenCalled()
    expect(api.decideGuestbookEntry).toHaveBeenCalledWith(SLUG, 'm1', 'publish')
    // And the selection did not survive the change of tab, in either direction.
    await userEvent.click(screen.getByRole('tab', { name: /^Photos/ }))
    expect(screen.getByRole('checkbox')).not.toBeChecked()
  })

  it('ignores F on messages and leaves Space to the browser', async () => {
    const api = apiWith([aMessage()])
    renderConsole(api, '?vue=messages')
    await screen.findByText('Bravo les mariés')
    await userEvent.keyboard('j')

    await userEvent.keyboard('f')
    expect(api.highlightPhoto).not.toHaveBeenCalled()
    // `fireEvent` returns false when the handler called `preventDefault`.
    expect(fireEvent.keyDown(window, { key: ' ' })).toBe(true)
  })

  it('takes Space on the photo tab, where it selects', async () => {
    renderConsole(apiWith([aMessage()]))
    await screen.findByRole('tab', { name: /^Messages/ })

    expect(fireEvent.keyDown(window, { key: ' ' })).toBe(false)
  })

  it('reads the book again on guestbook.changed, and not on a photo signal', async () => {
    const api = apiWith([aMessage()])
    renderConsole(api, '?vue=messages')
    await screen.findByText('Bravo les mariés')
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const reads = (api.guestbookQueue as ReturnType<typeof vi.fn>).mock.calls.length

    emitSignal('photo.moderated')
    await act(() => vi.advanceTimersByTimeAsync(SIGNAL_DEBOUNCE_MS * 2))
    expect(api.guestbookQueue).toHaveBeenCalledTimes(reads)

    emitSignal('guestbook.changed')
    await act(() => vi.advanceTimersByTimeAsync(SIGNAL_DEBOUNCE_MS))
    expect(api.guestbookQueue).toHaveBeenCalledTimes(reads + 1)
  })

  it('reads the messages again when the stream reopens after a drop', async () => {
    // The replay log is gone when the last connection leaves: a console alone on the event
    // gets no guestbook.changed for what guests wrote during the gap.
    const api = apiWith([aMessage()])
    renderConsole(api, '?vue=messages')
    await screen.findByText('Bravo les mariés')
    vi.useFakeTimers({ shouldAdvanceTime: true })
    act(() => FakeEventSource.latest('the console').emitDrop())
    const reads = (api.guestbookQueue as ReturnType<typeof vi.fn>).mock.calls.length

    act(() => FakeEventSource.latest('the console').emitOpen())
    await act(() => vi.advanceTimersByTimeAsync(SIGNAL_DEBOUNCE_MS))

    expect(api.guestbookQueue).toHaveBeenCalledTimes(reads + 1)
  })

  it('shows a message written between the first read and the stream opening', async () => {
    // A fresh stream replays nothing: the message was signalled to nobody, and the host would
    // open the tab on an empty book.
    const late = aMessage({ id: 'm2', text: 'Arrivé en retard' })
    const api = apiWith([], eventWith(), {
      guestbookQueue: vi
        .fn<Api['guestbookQueue']>()
        .mockResolvedValueOnce({ items: [], pendingCount: 0, ...QUIET_VOICE_BOOK })
        .mockResolvedValue({ items: [late], pendingCount: 1, ...QUIET_VOICE_BOOK }),
    })
    renderConsole(api, '?vue=messages')
    await waitFor(() => expect(api.guestbookQueue).toHaveBeenCalledTimes(1))

    act(() => FakeEventSource.latest('the console').emitOpen())

    expect(await screen.findByText('Arrivé en retard')).toBeInTheDocument()
  })

  it('is read-only when the event is archived: no decision button, keys do nothing', async () => {
    const api = apiWith([aMessage()], eventWith({}, { status: 'archived' }))
    renderConsole(api, '?vue=messages')
    await screen.findByText('Bravo les mariés')

    expect(screen.queryByRole('button', { name: /Publier/ })).toBeNull()
    await userEvent.keyboard('jp')
    expect(api.decideGuestbookEntry).not.toHaveBeenCalled()
  })

  it('in automatic moderation counts what went up since the last visit, and opens on the wall', async () => {
    const onWall = aMessage({
      status: 'published',
      allowedDecisions: ['hide', 'reject'],
      createdAt: '2999-01-01T00:00:00.000Z',
    })
    const old = aMessage({ id: 'm0', status: 'published', createdAt: '2020-01-01T00:00:00.000Z' })
    const api = apiWith([onWall, old], eventWith({ moderation: 'auto' }))
    renderConsole(api)

    const tab = await screen.findByRole('tab', { name: fr.moderation.tabFresh('Messages', 1) })
    await userEvent.click(tab)

    expect(
      await screen.findByRole('button', { name: fr.moderation.filterPublished }),
    ).toHaveAttribute('aria-pressed', 'true')
  })

  it('speaks of no screen for a written message of an event that keeps messages off the wall', async () => {
    const published = aMessage({ status: 'published', allowedDecisions: ['hide'] })
    const api = apiWith([published], eventWith({ guestbookOnWall: false }), {
      decideGuestbookEntry: vi.fn(async () => undefined),
    })
    renderConsole(api, '?vue=messages')

    expect(
      await screen.findByRole('button', { name: fr.moderation.filterPublishedMessages }),
    ).toBeVisible()
    expect(screen.queryByRole('button', { name: fr.moderation.filterPublished })).toBeNull()
    expect(await screen.findByText(fr.guestbook.statusPublishedNotOnWall)).toBeVisible()
    const list = screen.getByRole('list', { name: fr.moderation.messagesListLabel })
    expect(within(list).queryByText(fr.guestbookHost.statusPublished)).toBeNull()
    await userEvent.click(
      screen.getByRole('button', { name: fr.guestbookHost.removeFromBookOf('Léa') }),
    )
    expect(await screen.findByText(fr.moderation.messageRemoved('Léa'))).toBeInTheDocument()
    expect(screen.queryByText(fr.moderation.messageHidden('Léa'))).toBeNull()
  })

  it.each([
    ['keeps messages off the wall', { guestbookOnWall: false }],
    ['takes voice messages', { guestbookVoice: { enabled: true } }],
  ])(
    'does not call its published list « on screen » when the event %s',
    async (_name, settings) => {
      const api = apiWith([], eventWith(settings as Parameters<typeof eventSettings>[0]))
      renderConsole(api, '?vue=messages')

      expect(
        await screen.findByRole('button', { name: fr.moderation.filterPublishedMessages }),
      ).toBeVisible()
    },
  )
})

describe('ModerationPage, what a message is called when nothing is on a screen', () => {
  beforeEach(() => {
    FakeEventSource.reset()
    vi.stubGlobal('EventSource', FakeEventSource)
  })
  afterEach(() => vi.unstubAllGlobals())

  const voice = {
    state: 'ready',
    durationMs: 12_000,
  } as GuestbookQueueItemDto['voice']

  it.each([
    ['written', 'p', null, 'published', fr.moderation.messageAlreadyPublished],
    ['voice', 'p', voice, 'published', fr.moderation.messageAlreadyPublished],
    ['written', 'r', null, 'rejected', fr.moderation.messageAlreadyRefused],
    ['written', 'h', null, 'pending', fr.moderation.messageNotPublished],
  ] as const)(
    'answers the key of a %s message (%s) in the words of a message',
    async (_kind, key, voiceOfIt, status, said) => {
      const item = aMessage({
        status,
        voice: voiceOfIt,
        text: voiceOfIt === null ? 'Bravo les mariés' : '',
        allowedDecisions: key === 'h' ? ['publish'] : ['hide'],
      })
      const api = apiWith([], eventWith({ guestbookOnWall: false }), {
        guestbookQueue: vi.fn(async () => ({
          items: [item],
          pendingCount: 0,
          ...QUIET_VOICE_BOOK,
        })),
      })
      renderConsole(api, '?vue=messages')
      await screen.findByRole('list', { name: fr.moderation.messagesListLabel })

      await userEvent.keyboard('j')
      await userEvent.keyboard(key)

      expect(await screen.findByText(said)).toBeVisible()
    },
  )

  it('promises no screen to the next message of an empty queue', async () => {
    const api = apiWith([], eventWith({ moderation: 'auto', guestbookOnWall: false }))
    renderConsole(api)
    await openMessages()
    await userEvent.click(screen.getByRole('button', { name: fr.moderation.filterPending }))

    expect(await screen.findByText(fr.moderation.messagesEmptyHintAutoOffWall)).toBeVisible()
    expect(screen.queryByText(fr.moderation.messagesEmptyHintAuto)).toBeNull()
  })

  it('offers to publish, not to put back on screen, a message taken off the book', async () => {
    const removed = aMessage({ status: 'hidden', allowedDecisions: ['publish'] })
    const api = apiWith([], eventWith({ guestbookOnWall: false }), {
      guestbookQueue: vi.fn(async () => ({
        items: [removed],
        pendingCount: 0,
        ...QUIET_VOICE_BOOK,
      })),
    })
    renderConsole(api, '?vue=messages')

    expect(
      await screen.findByRole('button', { name: fr.moderation.publishMessageOf('Léa') }),
    ).toHaveTextContent(fr.moderation.publish)
    expect(screen.queryByText(fr.moderation.republish)).toBeNull()
  })
})
