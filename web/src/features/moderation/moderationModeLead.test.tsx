import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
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

  it.each([
    ['a moderator, who may not change it', { role: 'moderator' as const }],
    ['an archived event, where nothing changes', { status: 'archived' as const }],
  ])('says the sentence without a link to %s', async (_who, overrides) => {
    render(apiFor(auto(overrides)))

    expect(await screen.findByText(fr.moderation.introAuto)).toBeInTheDocument()
    expect(settingLink()).toBeNull()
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

    expect(await screen.findByText(fr.moderation.messagesEmptyHintAuto)).toBeInTheDocument()
  })

  it('keeps the usual hint under « Toutes », where published photos do arrive', async () => {
    renderWithProviders(<ModerationPage onSwitchView={vi.fn()} />, options(apiFor(auto()), ''))

    await userEvent.click(await screen.findByRole('button', { name: fr.moderation.filterAll }))

    await waitFor(() => expect(screen.getByText(fr.moderation.emptyHint)).toBeInTheDocument())
  })
})
