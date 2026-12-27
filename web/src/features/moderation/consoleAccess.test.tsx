import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, screen } from '@testing-library/react'
import { MobileModerationPage } from './MobileModerationPage'
import { ConsoleWording } from '../../lib/i18n/ConsoleWording'
import { ModerationPage } from './ModerationPage'
import { ACCESS_CHECK_MS } from './hooks/useConsoleEvent'
import { ApiError } from '../../lib/http'
import { fr } from '../../lib/i18n/fr'
import {
  aModerationPhoto,
  anEventDto,
  eventSettings,
  fakeApi,
  renderWithProviders,
} from '../../testing/renderWithProviders'
import type { Api } from '../../lib/api/client'
import { FakeEventSource } from '../../testing/fakeEventSource'

/** Both views of the queue, when the console is no longer allowed to be where it is. */
const SLUG = 'camille-et-sacha'

const render = (Page: typeof ModerationPage, api: Api, search = '') =>
  renderWithProviders(
    <ConsoleWording active>
      <Page onSwitchView={vi.fn()} />
    </ConsoleWording>,
    {
      api,
      route: `/admin/events/${SLUG}/moderation${search}`,
      path: '/admin/events/:slug/moderation',
    },
  )

const queue = {
  items: [aModerationPhoto({ id: 'photo-1', authorName: 'Léa' })],
  pendingCount: 1,
  nextCursor: null,
}

/** An event the server serves until `withdraw()`, and `404 event.notFound` from then on. */
const server = () => {
  let answer: 'served' | 'withdrawn' | 'offline' = 'served'
  const api = fakeApi({
    getEvent: vi.fn(async () => {
      if (answer === 'withdrawn') throw new ApiError(404, 'event.notFound')
      if (answer === 'offline') throw ApiError.network()
      return anEventDto({ settings: eventSettings({ allowGuestbook: false }) })
    }),
    moderationQueue: vi.fn(async () => queue),
  })
  return {
    api,
    becomes: (next: typeof answer) => {
      answer = next
    },
  }
}

const settle = () => act(async () => vi.advanceTimersByTimeAsync(0))
const openStream = async () => {
  act(() => FakeEventSource.latest('the console').emitOpen())
  await settle()
}
const dropStream = async () => {
  act(() => FakeEventSource.latest('the console').emitDrop())
  await settle()
}

beforeEach(() => {
  FakeEventSource.reset()
  vi.stubGlobal('EventSource', FakeEventSource)
  vi.useFakeTimers({ shouldAdvanceTime: true })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe.each([
  ['phone', MobileModerationPage],
  ['laptop', ModerationPage],
])('the %s console', (_view, Page) => {
  it('says the access is gone once the stream drops and the event answers not found', async () => {
    const box = server()
    render(Page, box.api)
    await settle()
    await openStream()

    box.becomes('withdrawn')
    await dropStream()

    expect(screen.getByText(fr.consoleErrors['event.notFound'])).toBeVisible()
    expect(screen.queryByText(fr.moderation.liveLost)).toBeNull()
    expect(screen.queryByRole('button', { name: fr.app.retry })).toBeNull()
    // Nothing is left to retry: the stream is closed and no other one is opened.
    expect(FakeEventSource.latest('the console').closed).toBe(true)
    const opened = FakeEventSource.instances.length
    await act(async () => vi.advanceTimersByTimeAsync(ACCESS_CHECK_MS * 3))
    expect(FakeEventSource.instances).toHaveLength(opened)
  })

  it('keeps saying the connection is lost while nothing answers', async () => {
    const box = server()
    render(Page, box.api)
    await settle()
    await openStream()

    box.becomes('offline')
    await dropStream()

    expect(screen.getByText(fr.moderation.liveLost)).toBeVisible()
    expect(screen.queryByText(fr.consoleErrors['event.notFound'])).toBeNull()
  })

  it('finds out an access withdrawn during the outage, without a reload', async () => {
    const box = server()
    render(Page, box.api)
    await settle()
    await openStream()
    box.becomes('offline')
    await dropStream()

    box.becomes('withdrawn')
    await act(async () => vi.advanceTimersByTimeAsync(ACCESS_CHECK_MS))

    expect(screen.getByText(fr.consoleErrors['event.notFound'])).toBeVisible()
  })

  it('stops asking once the stream is back', async () => {
    const box = server()
    render(Page, box.api)
    await settle()
    await openStream()
    await dropStream()
    await openStream()
    const reads = vi.mocked(box.api.getEvent).mock.calls.length

    // Short of the stream's silence watchdog (45 s), which would be a drop of its own.
    await act(async () => vi.advanceTimersByTimeAsync(ACCESS_CHECK_MS + 5_000))

    expect(box.api.getEvent).toHaveBeenCalledTimes(reads)
  })

  it('says nothing of the connection to a console nobody is looking at', async () => {
    const box = server()
    render(Page, box.api)
    await settle()
    await openStream()
    box.becomes('offline')
    await dropStream()
    const reads = vi.mocked(box.api.getEvent).mock.calls.length
    const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')

    await act(async () => vi.advanceTimersByTimeAsync(ACCESS_CHECK_MS * 2))

    expect(box.api.getEvent).toHaveBeenCalledTimes(reads)
    hidden.mockRestore()
  })

  it('offers no retry either on a suspended account’s messages', async () => {
    const api = fakeApi({
      getEvent: vi.fn(async () => anEventDto({ suspended: true })),
      moderationQueue: vi.fn(async () => {
        throw new ApiError(403, 'client.suspended')
      }),
      guestbookQueue: vi.fn(async () => {
        throw new ApiError(403, 'client.suspended')
      }),
    })

    render(Page, api, '?vue=messages')
    await settle()

    expect(screen.getByText(fr.moderation.messagesLoadFailed)).toBeVisible()
    expect(screen.queryByRole('button', { name: fr.app.retry })).toBeNull()
  })

  it('offers no retry that a suspended account could never pass', async () => {
    const api = fakeApi({
      getEvent: vi.fn(async () => anEventDto({ suspended: true })),
      moderationQueue: vi.fn(async () => {
        throw new ApiError(403, 'client.suspended')
      }),
    })

    render(Page, api)
    await settle()

    expect(screen.getByText(fr.errors['client.suspended'])).toBeVisible()
    expect(screen.queryByRole('button', { name: fr.app.retry })).toBeNull()
    // The wall's remote is refused with the rest.
    expect(screen.queryByRole('link', { name: fr.wallRemote.title })).toBeNull()
  })
})
