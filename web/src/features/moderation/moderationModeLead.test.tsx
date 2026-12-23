import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ModerationPage } from './ModerationPage'
import { MobileModerationPage } from './MobileModerationPage'
import {
  aModerationPhoto,
  anEventDto,
  eventSettings,
  fakeApi,
  renderWithProviders,
} from '../../testing/renderWithProviders'
import { FakeEventSource } from '../../testing/fakeEventSource'
import { QUIET_VOICE_BOOK } from '../../testing/guestbookVoiceFixtures'
import { fr } from '../../lib/i18n/fr'
import type { Api } from '../../lib/api/client'
import type { EventDto } from '../../lib/api/dto'

/**
 * What the two consoles say of the screen (spec 54, 1.2): the sentence reads the moderation mode. It
 * used to promise a validation that does not exist once the event publishes on arrival.
 */
const SLUG = 'camille-et-sacha'

const auto = (overrides: Partial<EventDto> = {}, guestbook = true): EventDto =>
  anEventDto({
    settings: eventSettings({ moderation: 'auto', allowGuestbook: guestbook }),
    ...overrides,
  })

const manual = (): EventDto =>
  anEventDto({ settings: eventSettings({ moderation: 'manual', allowGuestbook: true }) })

const HELD: Partial<EventDto> = {
  reveal: {
    enabled: true,
    revealed: false,
    atMs: null,
    readyCount: 0,
    serverNowMs: 0,
    film: false,
  },
}

const apiFor = (event: EventDto, overrides: Partial<Api> = {}): Api =>
  fakeApi({
    getEvent: vi.fn(async () => event),
    guestbookQueue: vi.fn(async () => ({ items: [], pendingCount: 0, ...QUIET_VOICE_BOOK })),
    ...overrides,
  })

const options = (api: Api, search: string) => ({
  api,
  route: `/admin/events/${SLUG}/moderation${search}`,
  path: '/admin/events/:slug/moderation',
})

const SURFACES = [
  [
    'the laptop',
    (api: Api, search = '') =>
      renderWithProviders(<ModerationPage onSwitchView={vi.fn()} />, options(api, search)),
    fr.moderation.intro,
  ],
  [
    'the phone',
    (api: Api, search = '') =>
      renderWithProviders(<MobileModerationPage onSwitchView={vi.fn()} />, options(api, search)),
    fr.mobileModeration.intro,
  ],
] as const

const settingLink = () => screen.queryByRole('link', { name: fr.moderation.modeSettingName })

beforeEach(() => {
  FakeEventSource.reset()
  vi.stubGlobal('EventSource', FakeEventSource)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe.each(SURFACES)('the moderation sentence on %s', (_surface, render, manualSentence) => {
  it('says the photos go straight to the screen, with a way to the setting', async () => {
    render(apiFor(auto()))

    expect(await screen.findByText(fr.moderation.introAuto)).toBeInTheDocument()
    expect(settingLink()).toHaveAttribute('href', `/admin/events/${SLUG}/settings#guests`)
    expect(screen.queryByText(fr.moderation.intro)).toBeNull()
    expect(screen.queryByText(fr.moderation.emptyHint)).toBeNull()
  })

  it('keeps the usual sentence, and no link, when the host validates each photo', async () => {
    render(apiFor(manual()))

    await screen.findByRole('tab', { name: /^Messages/ })
    expect(await screen.findByText(manualSentence)).toBeInTheDocument()
    expect(screen.queryByText(fr.moderation.introAuto)).toBeNull()
    expect(settingLink()).toBeNull()
  })

  it('does not promise the screen while the disposable camera holds the photos back', async () => {
    render(apiFor(auto(HELD)))

    expect(await screen.findByText(fr.moderation.introAutoHeld)).toBeInTheDocument()
    expect(screen.queryByText(fr.moderation.introAuto)).toBeNull()
  })

  it('speaks of the messages, not of photos on a screen, on the messages tab', async () => {
    render(apiFor(auto()), '?vue=messages')

    expect(await screen.findByText(fr.moderation.introAutoMessages)).toBeInTheDocument()
    expect(screen.queryByText(fr.moderation.introAuto)).toBeNull()
    expect(screen.queryByText(fr.moderation.messagesEmptyHint)).toBeNull()
  })

  it('says the sentence without a link to a moderator, who may not change it', async () => {
    render(apiFor(auto({ role: 'moderator' })))

    expect(await screen.findByText(fr.moderation.introAuto)).toBeInTheDocument()
    expect(settingLink()).toBeNull()
  })

  it.each(['closed', 'archived'] as const)(
    'says nothing of the screen once the event is %s: no photo arrives any more',
    async (status) => {
      const api = apiFor(auto({ status }))
      render(api)

      await screen.findByRole('tab', { name: /^Messages/ })
      await waitFor(() => expect(api.getEvent).toHaveBeenCalled())
      expect(screen.queryByText(fr.moderation.introAuto)).toBeNull()
      expect(screen.queryByText(fr.moderation.intro)).toBeNull()
      expect(screen.queryByText(fr.moderation.emptyHintAuto)).toBeNull()
      expect(settingLink()).toBeNull()
    },
  )

  it('still says how messages are published once closed, while they are still taken', async () => {
    render(apiFor(auto({ status: 'closed' })), '?vue=messages')

    expect(await screen.findByText(fr.moderation.introAutoMessages)).toBeInTheDocument()
  })

  it('says nothing of the messages once archived', async () => {
    render(apiFor(auto({ status: 'archived' })), '?vue=messages')

    await screen.findByRole('tab', { name: /^Messages/, selected: true })
    expect(screen.queryByText(fr.moderation.introAutoMessages)).toBeNull()
    expect(screen.queryByText(fr.moderation.messagesEmptyHintAuto)).toBeNull()
    expect(screen.queryByText(fr.moderation.messagesEmptyHint)).toBeNull()
  })

  it('speaks of the screen again once a held evening has been revealed', async () => {
    render(apiFor(auto({ reveal: { ...HELD.reveal!, revealed: true } })))

    expect(await screen.findByText(fr.moderation.introAuto)).toBeInTheDocument()
    expect(screen.queryByText(fr.moderation.introAutoHeld)).toBeNull()
  })

  it.each(['event.settingsChanged', 'event.statusChanged'])(
    'reads the event again on %s, and says what is true now',
    async (type) => {
      const getEvent = vi.fn(async () => auto())
      render(apiFor(auto(), { getEvent }))
      expect(await screen.findByText(fr.moderation.introAuto)).toBeInTheDocument()

      getEvent.mockImplementation(async () => manual())
      act(() => {
        FakeEventSource.latest().emitSignal(type)
      })

      expect(await screen.findByText(manualSentence)).toBeInTheDocument()
      expect(screen.queryByText(fr.moderation.introAuto)).toBeNull()
    },
  )

  it('reads the event again when the stream opens, which replays nothing', async () => {
    const getEvent = vi.fn(async () => auto())
    render(apiFor(auto(), { getEvent }))
    expect(await screen.findByText(fr.moderation.introAuto)).toBeInTheDocument()

    getEvent.mockImplementation(async () => manual())
    act(() => {
      FakeEventSource.latest().emitOpen()
    })

    expect(await screen.findByText(manualSentence)).toBeInTheDocument()
  })

  it('reads the event again at the reveal hour, which nothing announces', async () => {
    const getEvent = vi.fn(async () =>
      auto({ reveal: { ...HELD.reveal!, atMs: 50, serverNowMs: 0 } }),
    )
    vi.spyOn(Math, 'random').mockReturnValue(0)
    render(apiFor(auto(), { getEvent }))
    expect(await screen.findByText(fr.moderation.introAutoHeld)).toBeInTheDocument()

    getEvent.mockImplementation(async () => auto())

    expect(await screen.findByText(fr.moderation.introAuto)).toBeInTheDocument()
  })

  it('keeps the decisions for a photo left waiting when the mode changed', async () => {
    const api = apiFor(auto(), {
      moderationQueue: vi.fn(async () => ({
        items: [aModerationPhoto()],
        pendingCount: 1,
        nextCursor: null,
      })),
    })
    render(api)

    expect(await screen.findByText(fr.moderation.introAuto)).toBeInTheDocument()
    expect(
      (await screen.findAllByRole('button', { name: new RegExp(`^${fr.moderation.publish}`) }))
        .length,
    ).toBeGreaterThan(0)
  })
})

describe('the sentence before the event is read', () => {
  it('promises nothing on the laptop', async () => {
    const api = apiFor(auto(), { getEvent: vi.fn(() => new Promise<EventDto>(() => {})) })
    renderWithProviders(<ModerationPage onSwitchView={vi.fn()} />, options(api, ''))

    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument()
    expect(screen.queryByText(fr.moderation.intro)).toBeNull()
  })
})

describe('the phone, in automatic publication with a photo still waiting', () => {
  it('keeps the gesture’s instructions for whoever cannot see the card', async () => {
    renderWithProviders(
      <MobileModerationPage onSwitchView={vi.fn()} />,
      options(
        apiFor(auto(), {
          moderationQueue: vi.fn(async () => ({
            items: [aModerationPhoto()],
            pendingCount: 1,
            nextCursor: null,
          })),
        }),
        '',
      ),
    )

    await screen.findByText(fr.moderation.introAuto)
    expect(await screen.findByText(fr.mobileModeration.intro)).toBeInTheDocument()
  })
})

describe.each(SURFACES)(
  'the empty lists of %s, when the host validates each photo',
  (_s, render) => {
    it('promises no new photo once the evening is over', async () => {
      render(apiFor({ ...manual(), status: 'closed' }))

      expect((await screen.findAllByText(fr.moderation.empty)).length).toBeGreaterThan(0)
      await waitFor(() => expect(screen.queryByText(fr.moderation.emptyHint)).toBeNull())
    })

    it('promises no new message once archived', async () => {
      render(apiFor({ ...manual(), status: 'archived' }), '?vue=messages')

      await screen.findAllByText(fr.moderation.messagesEmpty)
      expect(screen.queryByText(fr.moderation.messagesEmptyHint)).toBeNull()
    })
  },
)

/** The menu's link lands on « Toutes » when nothing waits (spec 54, 5.4): back to another list. */
const pressFilter = async (name: string): Promise<void> => {
  await waitFor(() =>
    expect(screen.getByRole('button', { name: fr.moderation.filterAll })).toHaveAttribute(
      'aria-pressed',
      'true',
    ),
  )
  await userEvent.click(screen.getByRole('button', { name }))
}

describe('the laptop, on an empty waiting list in automatic publication', () => {
  it('says where the new photos are, instead of promising they arrive here', async () => {
    renderWithProviders(<ModerationPage onSwitchView={vi.fn()} />, options(apiFor(auto()), ''))

    expect(await screen.findByText(fr.moderation.emptyHintAuto)).toBeInTheDocument()
  })

  it('says the same of the messages that were published on arrival', async () => {
    renderWithProviders(
      <ModerationPage onSwitchView={vi.fn()} />,
      options(apiFor(auto()), '?vue=messages'),
    )

    await pressFilter(fr.moderation.filterPending)

    expect(await screen.findByText(fr.moderation.messagesEmptyHintAuto)).toBeInTheDocument()
  })

  it('keeps the usual hint under « Tous » on the messages too', async () => {
    renderWithProviders(
      <ModerationPage onSwitchView={vi.fn()} />,
      options(apiFor(auto()), '?vue=messages'),
    )
    await pressFilter(fr.moderation.filterPending)
    await screen.findByText(fr.moderation.messagesEmptyHintAuto)

    await userEvent.click(screen.getByRole('button', { name: fr.moderation.filterAll }))

    expect(await screen.findByText(fr.moderation.messagesEmptyHint)).toBeInTheDocument()
  })

  it('keeps the usual hint under « Toutes », where published photos do arrive', async () => {
    renderWithProviders(<ModerationPage onSwitchView={vi.fn()} />, options(apiFor(auto()), ''))

    await userEvent.click(await screen.findByRole('button', { name: fr.moderation.filterAll }))

    await waitFor(() => expect(screen.getByText(fr.moderation.emptyHint)).toBeInTheDocument())
  })
})
