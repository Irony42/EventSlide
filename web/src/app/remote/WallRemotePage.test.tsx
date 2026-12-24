import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Route, Routes } from 'react-router-dom'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { EventLayout } from '../../features/admin/eventLayout/EventLayout'
import { ApiError } from '../../lib/http'
import { fr } from '../../lib/i18n/fr'
import { aRevealBlock } from '../../testing/revealFixtures'
import { deferred } from '../../testing/deferred'
import { FakeEventSource } from '../../testing/fakeEventSource'
import {
  aModerationPhoto,
  aWallRemote,
  anAnnouncement,
  anEventDto,
  eventSettings,
  fakeApi,
  renderWithProviders,
} from '../../testing/renderWithProviders'
import type {
  AnnouncementDto,
  EventDto,
  HostChallengeResponse,
  WallRemoteResponseDto,
} from '../../lib/api/dto'
import { WallRemotePage } from './WallRemotePage'

const copy = fr.wallRemote
const NOW = Date.parse('2026-06-20T21:00:00.000Z')
const iso = (seconds: number): string => new Date(NOW + seconds * 1000).toISOString()
const remoteAt = (overrides: Partial<WallRemoteResponseDto> = {}) =>
  aWallRemote({ serverNowMs: NOW, ...overrides })

const lea = aModerationPhoto({ id: 'a', status: 'published', authorName: 'Léa' })
/** The thumbnail's name carries the second of the upload, whatever this machine's zone says. */
const LEA = new RegExp(`^${fr.wallRemote.openPhoto('Léa', '').trim()}`, 'u')
const SHEET = fr.moderation.photoOf('Léa')

interface Setup {
  readonly event?: Partial<EventDto>
  readonly remote?: WallRemoteResponseDto
  readonly announcements?: readonly AnnouncementDto[]
  readonly challenge?: HostChallengeResponse
  readonly api?: Parameters<typeof fakeApi>[0]
}

const renderRemote = (setup: Setup = {}) => {
  const api = fakeApi({
    getEvent: vi.fn(async () => anEventDto({ status: 'live', ...setup.event })),
    wallRemote: vi.fn(async () => setup.remote ?? remoteAt()),
    moderationQueue: vi.fn(async () => ({ items: [lea], pendingCount: 0, nextCursor: null })),
    listAnnouncements: vi.fn(async () => ({
      announcements: [...(setup.announcements ?? [])],
      serverNowMs: NOW,
    })),
    getChallenge: vi.fn(
      async () => setup.challenge ?? { serverNowMs: NOW, challenge: null, recent: [] },
    ),
    ...setup.api,
  })
  renderWithProviders(
    <Routes>
      <Route element={<EventLayout />}>
        <Route path="/admin/events/:slug/remote" element={<WallRemotePage />} />
      </Route>
    </Routes>,
    { api, route: '/admin/events/camille-et-sacha/remote' },
  )
  return api
}

const banner = () => screen.findByRole('status', { name: '' }).catch(() => null)

beforeEach(() => {
  FakeEventSource.reset()
  vi.stubGlobal('EventSource', FakeEventSource)
  // This machine runs three minutes ahead of the server: every deadline must still be judged on the
  // server's clock (`serverNowMs`), never on this one.
  vi.useFakeTimers({ toFake: ['Date'], now: NOW + 180_000 })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** The banner as a sighted host reads it, once the page has drawn. */
const bannerText = async (): Promise<string> => {
  await screen.findByRole('heading', { level: 1, name: copy.title })
  return (await screen.findByTestId('remote-banner')).textContent ?? ''
}

describe('the remote page: status banner', () => {
  it('says the wall is playing', async () => {
    renderRemote()
    expect(await bannerText()).toContain(copy.status.running)
    void banner
  })

  it('says since when the wall is paused', async () => {
    renderRemote({ remote: remoteAt({ paused: true, pausedAt: iso(-300) }) })
    expect(await bannerText()).toMatch(/Le mur est en pause depuis \d/)
  })

  it('words the hint under the button for the state it is in', async () => {
    renderRemote()
    expect(await screen.findByText(copy.pauseHint)).toBeVisible()
    expect(screen.queryByText(copy.resumeHint)).not.toBeInTheDocument()
  })

  it('does not say the wall stays paused once it is paused', async () => {
    renderRemote({ remote: remoteAt({ paused: true, pausedAt: iso(-300) }) })
    expect(await screen.findByText(copy.resumeHint)).toBeVisible()
    expect(screen.queryByText(copy.pauseHint)).not.toBeInTheDocument()
  })

  it('says which photograph is on screen and the seconds left, on the server’s clock', async () => {
    renderRemote({ remote: remoteAt({ featured: { photoId: 'a', until: iso(24) } }) })
    expect(await bannerText()).toContain('Photo de Léa à l’écran · encore 24 s')
  })

  it('says when the QR card comes back', async () => {
    renderRemote({ remote: remoteAt({ qrHiddenUntil: iso(600) }) })
    expect(await bannerText()).toMatch(/Carte QR masquée · revient à \d/)
  })

  it('judges a deadline on the server’s clock, whatever this machine’s says', async () => {
    // The server says it is 21:00:00 and the featuring ends at 21:00:24: 24 s left, though this
    // machine's clock says 21:03:00.
    renderRemote({ remote: remoteAt({ featured: { photoId: 'a', until: iso(24) } }) })
    expect(await bannerText()).toContain('encore 24 s')
  })
})

describe('the remote page: open screens (spec 40, 2.8)', () => {
  it('says the remote controls nothing when no screen is open', async () => {
    renderRemote({ remote: remoteAt({ screens: 0 }) })
    expect(await bannerText()).toContain(
      'Aucun écran ouvert : la télécommande ne commande rien pour l’instant.',
    )
  })

  it('says one screen is open, in the singular', async () => {
    renderRemote({ remote: remoteAt({ screens: 1 }) })
    const text = await bannerText()
    expect(text).toContain('1 écran ouvert')
    expect(text).not.toContain('Aucun écran')
  })

  it('says how many screens are open when there are several', async () => {
    renderRemote({ remote: remoteAt({ screens: 2 }) })
    expect(await bannerText()).toContain('2 écrans ouverts')
  })

  it('reads the remote again every thirty seconds, so a screen opened later shows up', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: NOW })
    const reads = vi
      .fn<() => Promise<WallRemoteResponseDto>>()
      .mockResolvedValueOnce(remoteAt({ screens: 0 }))
      .mockResolvedValue(remoteAt({ screens: 2 }))
    renderRemote({ api: { wallRemote: reads } })
    expect(await bannerText()).toContain('Aucun écran ouvert')
    expect(reads).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(29_000)
    expect(reads).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(1_500)
    await vi.waitFor(() => expect(reads).toHaveBeenCalledTimes(2))
    await vi.waitFor(() =>
      expect(screen.getByTestId('remote-banner').textContent).toContain('2 écrans ouverts'),
    )
  })

  it('does not read again on the timer while the page is hidden', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: NOW })
    const reads = vi.fn(async () => remoteAt())
    renderRemote({ api: { wallRemote: reads } })
    await bannerText()
    const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')

    await vi.advanceTimersByTimeAsync(65_000)
    // React flushes a state change on a real timer: give it the time a read would have needed.
    await new Promise((resolve) => setTimeout(resolve, 50))

    expect(reads).toHaveBeenCalledTimes(1)
    hidden.mockRestore()
  })
})

describe('the remote page: pause', () => {
  it('toggles with the state the server answered, under its full names', async () => {
    const user = userEvent.setup()
    const api = renderRemote()
    const pause = await screen.findByRole('button', { name: copy.pause })
    expect(pause).toHaveAttribute('aria-pressed', 'false')

    await user.click(pause)
    expect(api.pauseWallRemote).toHaveBeenCalledWith('camille-et-sacha')
    const resume = await screen.findByRole('button', { name: copy.resume })
    expect(resume).toHaveAttribute('aria-pressed', 'true')

    await user.click(resume)
    expect(api.resumeWallRemote).toHaveBeenCalledWith('camille-et-sacha')
    expect(await screen.findByRole('button', { name: copy.pause })).toBeVisible()
  })

  it('shows a pause another phone set, as soon as the stream says so', async () => {
    const api = renderRemote()
    await screen.findByRole('button', { name: copy.pause })
    vi.mocked(api.wallRemote).mockResolvedValue(remoteAt({ paused: true, pausedAt: iso(-1) }))
    for (const stream of FakeEventSource.instances) stream.emitSignal('wall.remoteChanged')
    expect(await screen.findByRole('button', { name: copy.resume })).toBeVisible()
    expect(api.wallRemote).toHaveBeenCalledTimes(2)
  })
})

describe('the remote page: the stream opening', () => {
  it('shows a pause another phone set between the first read and the stream opening', async () => {
    // A fresh stream replays nothing: the change was signalled to nobody, and a remote that still
    // says "Pause" tells the host the wall is playing when it is not.
    const api = renderRemote()
    await screen.findByRole('button', { name: copy.pause })
    vi.mocked(api.wallRemote).mockResolvedValue(remoteAt({ paused: true, pausedAt: iso(-1) }))

    for (const stream of FakeEventSource.instances) stream.emitOpen()

    expect(await screen.findByRole('button', { name: copy.resume })).toBeVisible()
    expect(api.wallRemote).toHaveBeenCalledTimes(2)
  })

  it('shows a photograph published between the first read and the stream opening', async () => {
    const api = renderRemote()
    await screen.findByRole('button', { name: copy.pause })
    const reads = vi.mocked(api.moderationQueue).mock.calls.length
    vi.mocked(api.moderationQueue).mockResolvedValue({
      items: [lea, aModerationPhoto({ id: 'b', status: 'published', authorName: 'Théo' })],
      pendingCount: 0,
      nextCursor: null,
    })

    for (const stream of FakeEventSource.instances) stream.emitOpen()

    // One extra read of each source (the grid is also read by the removal block, hence no exact count).
    await waitFor(() => {
      expect(vi.mocked(api.moderationQueue).mock.calls.length).toBeGreaterThan(reads)
      expect(api.wallRemote).toHaveBeenCalledTimes(2)
      expect(api.listAnnouncements).toHaveBeenCalledTimes(2)
      expect(api.getChallenge).toHaveBeenCalledTimes(2)
    })
  })
})

describe('the remote page: put a photo in front', () => {
  it('opens a sheet with the photograph, 30 s by default, and sends the chosen length', async () => {
    const user = userEvent.setup()
    const api = renderRemote()
    await user.click(await screen.findByRole('button', { name: LEA }))

    const sheet = await screen.findByRole('dialog', { name: SHEET })
    expect(within(sheet).getByRole('radio', { name: copy.duration30 })).toBeChecked()

    await user.click(within(sheet).getByRole('radio', { name: copy.duration60 }))
    await user.click(within(sheet).getByRole('button', { name: copy.putOnScreen }))

    expect(api.featureWallPhoto).toHaveBeenCalledWith('camille-et-sacha', {
      photoId: 'a',
      seconds: 60,
    })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('sends 30 seconds when the length is left alone', async () => {
    const user = userEvent.setup()
    const api = renderRemote()
    await user.click(await screen.findByRole('button', { name: LEA }))
    await user.click(await screen.findByRole('button', { name: copy.putOnScreen }))
    expect(api.featureWallPhoto).toHaveBeenCalledWith('camille-et-sacha', {
      photoId: 'a',
      seconds: 30,
    })
  })

  it('offers “jusqu’à ce que je la retire” as the longest length the server accepts', async () => {
    const user = userEvent.setup()
    const api = renderRemote()
    await user.click(await screen.findByRole('button', { name: LEA }))
    await user.click(await screen.findByRole('radio', { name: copy.durationUntilRemoved }))
    await user.click(screen.getByRole('button', { name: copy.putOnScreen }))
    expect(api.featureWallPhoto).toHaveBeenCalledWith('camille-et-sacha', {
      photoId: 'a',
      seconds: 600,
    })
  })

  it('says why a photograph that is not on the wall was refused, and keeps the sheet open', async () => {
    const user = userEvent.setup()
    renderRemote({
      api: {
        featureWallPhoto: vi.fn(() => Promise.reject(new ApiError(409, 'wallRemote.notOnWall'))),
      },
    })
    await user.click(await screen.findByRole('button', { name: LEA }))
    await user.click(await screen.findByRole('button', { name: copy.putOnScreen }))

    const sheet = await screen.findByRole('dialog', { name: SHEET })
    expect(await within(sheet).findByRole('alert')).toHaveTextContent(
      fr.errors['wallRemote.notOnWall'],
    )
  })

  it('removes the photograph from the front from the banner', async () => {
    const user = userEvent.setup()
    const api = renderRemote({ remote: remoteAt({ featured: { photoId: 'a', until: iso(24) } }) })
    await user.click(await screen.findByRole('button', { name: copy.clearFeatured }))
    expect(api.clearWallFeatured).toHaveBeenCalledWith('camille-et-sacha')
  })

  it('offers to remove it from the sheet of the photograph that is in front', async () => {
    const user = userEvent.setup()
    const api = renderRemote({ remote: remoteAt({ featured: { photoId: 'a', until: iso(24) } }) })
    await user.click(await screen.findByRole('button', { name: LEA }))
    const sheet = await screen.findByRole('dialog', { name: SHEET })
    await user.click(within(sheet).getByRole('button', { name: copy.clearFeatured }))
    expect(api.clearWallFeatured).toHaveBeenCalledTimes(1)
  })

  it('offers no remove button when nothing is in front', async () => {
    renderRemote()
    await screen.findByRole('button', { name: copy.pause })
    expect(screen.queryByRole('button', { name: copy.clearFeatured })).toBeNull()
  })
})

describe('the remote page: the QR card', () => {
  it('hides the card, then shows it again from the state the server answered', async () => {
    const user = userEvent.setup()
    const api = renderRemote({
      api: { hideWallQr: vi.fn(async () => remoteAt({ qrHiddenUntil: iso(600) })) },
    })
    await user.click(await screen.findByRole('button', { name: copy.hideQr }))
    expect(api.hideWallQr).toHaveBeenCalledWith('camille-et-sacha')
    await user.click(await screen.findByRole('button', { name: copy.showQr }))
    expect(api.showWallQr).toHaveBeenCalledWith('camille-et-sacha')
  })

  it('says a running challenge keeps the card visible, with no button', async () => {
    renderRemote({
      remote: remoteAt({ qrHiddenUntil: iso(600) }),
      challenge: {
        serverNowMs: NOW,
        recent: [],
        challenge: {
          id: 'c',
          missionId: null,
          prompt: 'Un selfie',
          startedAt: iso(-10),
          endsAt: iso(60),
          state: 'running',
          answers: 0,
        },
      },
    })
    expect(await screen.findByText(copy.qrChallenge, { normalizer: (text) => text })).toBeVisible()
    expect(screen.queryByRole('button', { name: copy.hideQr })).toBeNull()
    expect(screen.queryByRole('button', { name: copy.showQr })).toBeNull()
  })

  it('says the settings hid the card, and links to them for the owner only', async () => {
    const hidden = { settings: eventSettings({ wall: { qrVisible: false } }) }
    renderRemote({ event: { ...hidden, role: 'owner' } })
    expect(await screen.findByText(copy.qrSettingOff)).toBeVisible()
    expect(screen.getByRole('link', { name: copy.qrSettingLink })).toBeVisible()
    expect(screen.queryByRole('button', { name: copy.hideQr })).toBeNull()
  })

  it('does not link a moderator to the owner’s settings', async () => {
    renderRemote({
      event: { role: 'moderator', settings: eventSettings({ wall: { qrVisible: false } }) },
    })
    expect(await screen.findByText(copy.qrSettingOff)).toBeVisible()
    expect(screen.queryByRole('link', { name: copy.qrSettingLink })).toBeNull()
  })
})

describe('the remote page: announcements', () => {
  const card = anAnnouncement({
    id: 'card',
    text: 'Le gâteau',
    at: iso(-5),
    durationSeconds: 30,
    countdownSeconds: 0,
  })

  it('cuts one that is on screen', async () => {
    const user = userEvent.setup()
    const api = renderRemote({ announcements: [card] })
    await user.click(await screen.findByRole('button', { name: copy.cutAnnouncement }))
    expect(api.endAnnouncement).toHaveBeenCalledWith('camille-et-sacha', 'card')
  })

  it('cuts one during its countdown, before it appears', async () => {
    const user = userEvent.setup()
    const counting = anAnnouncement({
      id: 'cake',
      text: 'Le gâteau',
      at: iso(20),
      countdownSeconds: 60,
      durationSeconds: 30,
    })
    const api = renderRemote({ announcements: [counting] })
    await user.click(await screen.findByRole('button', { name: copy.cutAnnouncement }))
    expect(api.endAnnouncement).toHaveBeenCalledWith('camille-et-sacha', 'cake')
  })

  it('offers “Lancer maintenant” on the next ones, and launches', async () => {
    const user = userEvent.setup()
    const next = anAnnouncement({ id: 'n1', text: 'Discours', at: iso(900) })
    const api = renderRemote({ announcements: [next] })
    await user.click(await screen.findByRole('button', { name: copy.launchNow }))
    expect(api.launchAnnouncement).toHaveBeenCalledWith('camille-et-sacha', 'n1')
  })

  it('disables “Lancer maintenant” with its reason only for the kind that is on screen', async () => {
    renderRemote({
      announcements: [
        card,
        anAnnouncement({ id: 'n1', text: 'Discours', kind: 'fullscreen', at: iso(900) }),
        anAnnouncement({ id: 'n2', text: 'Buffet', kind: 'discreet', at: iso(1_200) }),
      ],
    })
    const buttons = await screen.findAllByRole('button', { name: copy.launchNow })
    expect(buttons).toHaveLength(2)
    expect(buttons[0]).toBeDisabled()
    expect(buttons[0]).toHaveAccessibleDescription(copy.launchBlocked)
    expect(buttons[1]).toBeEnabled()
  })

  it('links to the Annonces page and offers no form', async () => {
    renderRemote()
    const link = await screen.findByRole('link', { name: copy.writeAnnouncement })
    expect(link).toHaveAttribute('href', '/admin/events/camille-et-sacha/announcements')
    expect(screen.queryByRole('textbox')).toBeNull()
  })
})

describe('the remote page: the rest', () => {
  it('says a refusal in words and asks the server again', async () => {
    const user = userEvent.setup()
    const api = renderRemote({
      api: {
        pauseWallRemote: vi.fn(() => Promise.reject(new ApiError(409, 'wallRemote.eventNotOpen'))),
      },
    })
    await user.click(await screen.findByRole('button', { name: copy.pause }))
    expect(await screen.findByRole('alert')).toHaveTextContent(fr.errors['wallRemote.eventNotOpen'])
    await waitFor(() => expect(api.wallRemote).toHaveBeenCalledTimes(2))
  })

  it('offers a retry when the first read fails', async () => {
    renderRemote({ api: { wallRemote: vi.fn(() => Promise.reject(new ApiError(500, 'unknown'))) } })
    expect(await screen.findByRole('button', { name: fr.app.retry })).toBeVisible()
  })
})

describe('the remote page: reader and double-touch rules', () => {
  it('keeps the seconds out of the live region, so a reader is not told again every tick', async () => {
    renderRemote({ remote: remoteAt({ featured: { photoId: 'a', until: iso(24) } }) })
    await screen.findByRole('button', { name: copy.pause })
    const live = screen.getAllByRole('status').map((region) => region.textContent ?? '')
    expect(live.join(' ')).toContain(copy.status.featuredNow('Léa'))
    expect(live.join(' ')).not.toMatch(/encore/u)
  })

  it('does not say the card is hidden while a running challenge keeps it visible', async () => {
    renderRemote({
      remote: remoteAt({ qrHiddenUntil: iso(600) }),
      challenge: {
        serverNowMs: NOW,
        recent: [],
        challenge: {
          id: 'c',
          missionId: null,
          prompt: 'Un selfie',
          startedAt: iso(-10),
          endsAt: iso(60),
          state: 'running',
          answers: 0,
        },
      },
    })
    expect(await bannerText()).not.toContain('Carte QR masquée')
  })

  it('takes a second touch on “Lancer maintenant” for no second command', async () => {
    const user = userEvent.setup()
    const gate = deferred<{ announcement: AnnouncementDto }>()
    const next = anAnnouncement({ id: 'n1', text: 'Discours', at: iso(900) })
    const api = renderRemote({
      announcements: [next],
      api: { launchAnnouncement: vi.fn(() => gate.promise) },
    })
    const launch = await screen.findByRole('button', { name: copy.launchNow })
    await user.click(launch)
    await user.click(launch)
    expect(api.launchAnnouncement).toHaveBeenCalledTimes(1)
    gate.resolve({ announcement: next })
  })

  it('stops offering the cut once the server answered, before the next read of the list lands', async () => {
    const user = userEvent.setup()
    const card = anAnnouncement({
      id: 'card',
      at: iso(-5),
      durationSeconds: 30,
      countdownSeconds: 0,
    })
    // The first read lists the card; the one that follows the cut never answers within the test.
    const reads = vi
      .fn()
      .mockResolvedValueOnce({ announcements: [card], serverNowMs: NOW })
      .mockReturnValue(new Promise(() => undefined))
    renderRemote({
      api: {
        listAnnouncements: reads,
        endAnnouncement: vi.fn(async () => ({ announcement: { ...card, endedAt: iso(0) } })),
      },
    })
    await user.click(await screen.findByRole('button', { name: copy.cutAnnouncement }))
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: copy.cutAnnouncement })).toBeNull(),
    )
  })

  it('keeps the sheet and says why when taking the photograph off the front fails', async () => {
    const user = userEvent.setup()
    renderRemote({
      remote: remoteAt({ featured: { photoId: 'a', until: iso(24) } }),
      api: {
        clearWallFeatured: vi.fn(() =>
          Promise.reject(new ApiError(409, 'wallRemote.eventNotOpen')),
        ),
      },
    })
    await user.click(await screen.findByRole('button', { name: LEA }))
    const sheet = await screen.findByRole('dialog', { name: SHEET })
    await user.click(within(sheet).getByRole('button', { name: copy.clearFeatured }))
    expect(await within(sheet).findByRole('alert')).toHaveTextContent(
      fr.errors['wallRemote.eventNotOpen'],
    )
  })

  it('does not show an old refusal when the sheet opens again', async () => {
    const user = userEvent.setup()
    renderRemote({
      api: {
        pauseWallRemote: vi.fn(() => Promise.reject(new ApiError(409, 'wallRemote.eventNotOpen'))),
      },
    })
    await user.click(await screen.findByRole('button', { name: copy.pause }))
    await screen.findByRole('alert')
    await user.click(screen.getByRole('button', { name: LEA }))
    const sheet = await screen.findByRole('dialog', { name: SHEET })
    expect(within(sheet).queryByRole('alert')).toBeNull()
  })
})

describe('the remote page: the moment button', () => {
  const offer = { kind: 'maries', lengthSeconds: 18 }
  const button = () =>
    screen.findByRole('button', { name: copy.moment.launch(fr.wall.moments.names.maries) })

  it('has no moment block when the server offers none (setting off, or an ambiance without a host moment)', async () => {
    renderRemote({ remote: remoteAt({ momentOffer: null }) })
    await screen.findByRole('button', { name: copy.hideQr })
    expect(screen.queryByRole('button', { name: /^Lancer/u })).toBeNull()
    expect(screen.queryByRole('heading', { name: copy.moment.title })).toBeNull()
  })

  it('has no button for an offer that is not a host moment', async () => {
    renderRemote({ remote: remoteAt({ momentOffer: { kind: 'halloween', lengthSeconds: 13 } }) })
    await screen.findByRole('button', { name: copy.hideQr })
    expect(screen.queryByRole('heading', { name: copy.moment.title })).toBeNull()
  })

  it('names the ambiance’s moment on its button and says how long it lasts', async () => {
    renderRemote({ remote: remoteAt({ momentOffer: offer }) })
    expect(await button()).toBeEnabled()
    expect(screen.getByText(copy.moment.hint(18))).toBeVisible()
  })

  it('launches it with one touch', async () => {
    const api = renderRemote({ remote: remoteAt({ momentOffer: offer }) })
    await userEvent.setup().click(await button())
    await waitFor(() => expect(api.launchWallMoment).toHaveBeenCalledWith('camille-et-sacha'))
  })

  it('disables the button, with the time left, while the moment plays', async () => {
    renderRemote({
      remote: remoteAt({
        momentOffer: offer,
        moment: { kind: 'maries', startedAt: iso(-3), until: iso(15) },
      }),
    })
    expect(await button()).toBeDisabled()
    expect(screen.getByText(/Déjà en cours/u)).toBeVisible()
  })

  it('enables it again once the moment is over', async () => {
    renderRemote({
      remote: remoteAt({
        momentOffer: offer,
        moment: { kind: 'maries', startedAt: iso(-30), until: iso(-12) },
      }),
    })
    expect(await button()).toBeEnabled()
  })

  it('shows what the server refused, in words', async () => {
    renderRemote({
      remote: remoteAt({ momentOffer: offer }),
      api: {
        launchWallMoment: vi.fn(async () => {
          throw new ApiError(409, 'wallRemote.momentDisabled')
        }),
      },
    })
    await userEvent.setup().click(await button())
    expect(await screen.findByText(fr.errors['wallRemote.momentDisabled'])).toBeVisible()
  })
})

describe('the remote page: one grid, under the pause (spec 55, 3.4)', () => {
  const sacha = aModerationPhoto({ id: 'b', status: 'published', authorName: 'Sacha' })
  const two = () => vi.fn(async () => ({ items: [lea, sacha], pendingCount: 0, nextCursor: null }))
  const openLea = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole('button', { name: LEA }))
    return screen.findByRole('dialog', { name: SHEET })
  }
  const remove = (sheet: HTMLElement) =>
    within(sheet).getByRole('button', { name: fr.removeFromScreen.title })
  const thumb = () => screen.queryByRole('button', { name: LEA })

  it('draws one grid, right under the pause, and none further down', async () => {
    renderRemote()
    await screen.findByRole('button', { name: LEA })

    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    expect(headings[0]).toBe(fr.mobileModeration.onScreenTitle)
    // One photograph, one picture on the page: a second grid would draw it again.
    expect(document.querySelectorAll('img[src="' + lea.thumbUrl + '"]')).toHaveLength(1)
    expect(screen.queryByText(fr.removeFromScreen.title)).toBeNull()
  })

  it('offers both gestures on the photograph touched', async () => {
    const user = userEvent.setup()
    renderRemote()

    const sheet = await openLea(user)

    expect(remove(sheet)).toBeEnabled()
    expect(within(sheet).getByRole('button', { name: copy.putOnScreen })).toBeEnabled()
  })

  it('hides the photograph at once, before the server answers, with no confirmation', async () => {
    const user = userEvent.setup()
    const answer = deferred<never>()
    const moderate = vi.fn(() => answer.promise)
    renderRemote({ api: { moderationQueue: two(), moderate } })

    await user.click(remove(await openLea(user)))

    expect(moderate).toHaveBeenCalledWith('camille-et-sacha', 'a', 'hide')
    expect(thumb()).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: /Sacha/u })).toHaveFocus()
  })

  it('offers “Annuler” once the server agreed, which puts the photograph back on the wall', async () => {
    const user = userEvent.setup()
    const moderate = vi.fn(fakeApi().moderate)
    renderRemote({ api: { moderate } })

    await user.click(remove(await openLea(user)))
    expect(await screen.findByText(fr.removeFromScreen.removed('Léa'))).toBeVisible()
    await user.click(screen.getByRole('button', { name: fr.removeFromScreen.undo }))

    expect(moderate).toHaveBeenLastCalledWith('camille-et-sacha', 'a', 'publish', 'hidden')
    expect(await screen.findByRole('button', { name: LEA })).toBeVisible()
  })

  it('brings the photograph back, and says so, when the server refuses', async () => {
    const user = userEvent.setup()
    const moderate = vi.fn(async () => {
      throw new ApiError(409, 'photo.illegalTransition')
    })
    renderRemote({ api: { moderate } })

    await user.click(remove(await openLea(user)))

    expect(await screen.findByText(fr.errors['photo.illegalTransition'])).toBeVisible()
    expect(thumb()).toBeVisible()
    expect(screen.queryByText(fr.removeFromScreen.removed('Léa'))).toBeNull()
  })

  it('before the reveal, says the photos are kept, offers no featuring, and words the removal for it', async () => {
    const user = userEvent.setup()
    renderRemote({
      event: {
        reveal: { ...aRevealBlock({ atMs: NOW + 3_600_000, serverNowMs: NOW }), readyCount: 3 },
      },
    })

    expect(
      await screen.findByRole('heading', { name: fr.removeFromScreen.titleBeforeReveal }),
    ).toBeVisible()
    expect(await screen.findByText(copy.gridHintBeforeReveal)).toBeVisible()
    const sheet = await openLea(user)
    expect(within(sheet).queryByRole('button', { name: copy.putOnScreen })).toBeNull()
    expect(within(sheet).queryByText(copy.durationLegend)).toBeNull()

    await user.click(remove(sheet))

    expect(await screen.findByText(fr.removeFromScreen.removedBeforeReveal('Léa'))).toBeVisible()
  })

  it('keeps the refusal and the star one step further, behind “Plus d’options”', async () => {
    const user = userEvent.setup()
    const moderate = vi.fn(fakeApi().moderate)
    const highlightPhoto = vi.fn(fakeApi().highlightPhoto)
    renderRemote({ api: { moderate, highlightPhoto } })
    const sheet = await openLea(user)
    const refuse = () =>
      within(sheet).queryByRole('button', { name: fr.moderation.rejectPhoto('Léa') })
    expect(refuse()).toBeNull()

    await user.click(within(sheet).getByRole('button', { name: fr.removeFromScreen.moreOptions }))
    await user.click(
      within(sheet).getByRole('button', { name: new RegExp(fr.moderation.highlight, 'u') }),
    )
    expect(highlightPhoto).toHaveBeenCalledWith('camille-et-sacha', 'a')

    await user.click(refuse() as HTMLElement)
    expect(moderate).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: fr.removeFromScreen.rejectConfirm }))

    expect(moderate).toHaveBeenCalledWith('camille-et-sacha', 'a', 'reject')
    // The button that was touched is gone with its sheet: the keyboard is not left on the page's body.
    expect(screen.getByRole('heading', { name: fr.mobileModeration.onScreenTitle })).toHaveFocus()
  })
})

describe('the remote page: the sheet follows the grid (spec 55, 3.4)', () => {
  const published = (id: string, authorName: string) =>
    aModerationPhoto({ id, status: 'published', authorName })
  const queueOf = (items: readonly ReturnType<typeof published>[]) => ({
    items: [...items],
    pendingCount: 0,
    nextCursor: null,
  })
  const signal = (type: string) => {
    for (const stream of FakeEventSource.instances) stream.emitSignal(type)
  }
  const openLea = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole('button', { name: LEA }))
    return screen.findByRole('dialog', { name: SHEET })
  }

  it('closes, and says why, when another phone takes the open photograph off', async () => {
    const user = userEvent.setup()
    const moderationQueue = vi.fn(async () => queueOf([lea]))
    renderRemote({ api: { moderationQueue } })
    await openLea(user)

    moderationQueue.mockResolvedValue(queueOf([]))
    signal('photo.moderated')

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(await screen.findByText(copy.photoGone)).toBeVisible()
    expect(screen.getByRole('heading', { name: fr.mobileModeration.onScreenTitle })).toHaveFocus()
  })

  it('closes the confirmation of a refusal too', async () => {
    const user = userEvent.setup()
    const moderationQueue = vi.fn(async () => queueOf([lea]))
    const moderate = vi.fn(fakeApi().moderate)
    renderRemote({ api: { moderationQueue, moderate } })
    const sheet = await openLea(user)
    await user.click(within(sheet).getByRole('button', { name: fr.removeFromScreen.moreOptions }))
    await user.click(within(sheet).getByRole('button', { name: fr.moderation.rejectPhoto('Léa') }))
    expect(screen.getByRole('button', { name: fr.removeFromScreen.rejectConfirm })).toBeVisible()

    moderationQueue.mockResolvedValue(queueOf([]))
    signal('photo.moderated')

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(await screen.findByText(copy.photoGone)).toBeVisible()
    expect(moderate).not.toHaveBeenCalled()
  })

  it('says nothing of the kind for the host’s own removal', async () => {
    const user = userEvent.setup()
    renderRemote()
    const sheet = await openLea(user)

    await user.click(within(sheet).getByRole('button', { name: fr.removeFromScreen.title }))

    expect(await screen.findByText(fr.removeFromScreen.removed('Léa'))).toBeVisible()
    expect(screen.queryByText(copy.photoGone)).toBeNull()
  })

  /** A queue that honours the limit it is asked for, as the server does. */
  const honest = (rows: () => readonly ReturnType<typeof published>[]) =>
    vi.fn(async (_slug: string, query?: { readonly limit?: number }) =>
      queueOf(rows().slice(0, query?.limit ?? 60)),
    )
  const many = (count: number) =>
    Array.from({ length: count }, (_, index) => published(`p${index}`, `Invité ${index}`))

  it('draws twelve photographs, and reads further than what it draws', async () => {
    const rows = many(20)
    renderRemote({ api: { moderationQueue: honest(() => rows) } })

    await waitFor(() =>
      expect(screen.getAllByRole('button', { name: /^Photo de Invité /u })).toHaveLength(12),
    )
  })

  it('stays open for a photograph that newer ones only pushed out of the twelve', async () => {
    const user = userEvent.setup()
    const thumb = () => screen.queryByRole('button', { name: LEA, hidden: true })
    // The oldest of the twelve: one newer arrival pushes it out of the grid.
    let rows = [...many(11), lea]
    const moderationQueue = honest(() => rows)
    renderRemote({ api: { moderationQueue } })
    await openLea(user)

    rows = [published('new', 'Nouveau'), ...rows]
    signal('photo.moderated')

    expect(await screen.findByRole('button', { name: /^Photo de Nouveau/u })).toBeInTheDocument()
    expect(thumb()).toBeNull()
    expect(screen.getByRole('dialog', { name: SHEET })).toBeVisible()
    expect(screen.queryByText(copy.photoGone)).toBeNull()
  })
})

describe('the remote page: a reveal from another device (spec 55, 3.4)', () => {
  it('offers to put photographs in front once the event says it is revealed', async () => {
    const user = userEvent.setup()
    const held = {
      reveal: { ...aRevealBlock({ atMs: NOW + 3_600_000, serverNowMs: NOW }), readyCount: 1 },
    }
    const getEvent = vi.fn(async () => anEventDto({ status: 'live', ...held }))
    renderRemote({ api: { getEvent } })
    await screen.findByRole('heading', { name: fr.removeFromScreen.titleBeforeReveal })

    getEvent.mockResolvedValue(
      anEventDto({
        status: 'live',
        reveal: { ...aRevealBlock({ revealed: true, atMs: NOW, serverNowMs: NOW }), readyCount: 1 },
      }),
    )
    for (const stream of FakeEventSource.instances) stream.emitSignal('event.settingsChanged')

    await screen.findByRole('heading', { name: fr.mobileModeration.onScreenTitle })
    await user.click(screen.getByRole('button', { name: LEA }))
    const sheet = await screen.findByRole('dialog', { name: SHEET })
    expect(within(sheet).getByRole('button', { name: copy.putOnScreen })).toBeEnabled()
  })
})
