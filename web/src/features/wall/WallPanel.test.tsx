import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../lib/http'
import { DEFAULT_EVENT_THEME } from '../../design-system/eventTheme'
import { fr } from '../../lib/i18n/fr'
import {
  aWallItem,
  aWallResponse,
  anAnnouncement,
  anEventDto,
  eventSettings,
  fakeApi,
  renderWithProviders,
} from '../../testing/renderWithProviders'
import { CURSOR_IDLE_MS } from './hooks/useIdleCursor'
import { SAVE_DEBOUNCE_MS } from '../../lib/useSettingsAutosave'
import { PANEL_IDLE_MS } from './panel/WallSettingsPanel'
import { WallPage } from './WallPage'

/**
 * The owner's controls on the projected wall (spec 13).
 *
 * The rule under test is that the panel is a convenience for the person who holds the owner's
 * session and does not exist for anyone else: not hidden, absent. The server is the barrier
 * (`PATCH /settings` is owner-only and CSRF-protected, tested in the route tests).
 */

const ROUTE = '/e/camille-et-sacha/display'
const PATH = '/e/:slug/display'

const wall = () => aWallResponse({ items: [aWallItem()] })

const asOwner = () => anEventDto({ role: 'owner' })

const unauthenticated = () => {
  throw new ApiError(401, 'auth.required')
}

const renderWall = (overrides: Parameters<typeof fakeApi>[0] = {}) => {
  const api = fakeApi({ wall: vi.fn(async () => wall()), ...overrides })
  renderWithProviders(<WallPage />, { api, route: ROUTE, path: PATH })
  return api
}

const barButton = (name: string) => screen.findByRole('button', { name })

const panelLabel = fr.wall.panel.panelLabel

afterEach(() => {
  vi.useRealTimers()
})

describe('the settings panel is absent without the owner session', () => {
  it('has no controls, no panel and an inert R key for an anonymous browser', async () => {
    const api = renderWall({ getEvent: vi.fn(async () => unauthenticated()) })
    await screen.findByTestId('wall-slide')
    await waitFor(() => expect(api.getEvent).toHaveBeenCalled())

    await userEvent.keyboard('r')

    expect(screen.queryByRole('group', { name: fr.wall.panel.barLabel })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: fr.wall.panel.open })).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: panelLabel })).not.toBeInTheDocument()
  })

  it('has none for a moderator, who cannot write the settings', async () => {
    const api = renderWall({ getEvent: vi.fn(async () => anEventDto({ role: 'moderator' })) })
    await screen.findByTestId('wall-slide')
    await waitFor(() => expect(api.getEvent).toHaveBeenCalled())

    await userEvent.keyboard('r')

    expect(screen.queryByRole('button', { name: fr.wall.panel.open })).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: panelLabel })).not.toBeInTheDocument()
  })

  it('offers the way to sign in in the help, and no button anywhere', async () => {
    renderWall({ getEvent: vi.fn(async () => unauthenticated()) })
    await screen.findByTestId('wall-slide')

    await userEvent.keyboard('?')

    expect(await screen.findByRole('link', { name: fr.wall.panel.signInToSet })).toBeVisible()
    expect(screen.getByRole('dialog')).not.toHaveTextContent(fr.wall.panel.openHint)
  })

  it('asks who is there once, and only after the wall has something to show', async () => {
    const api = renderWall()
    await screen.findByTestId('wall-slide')

    await waitFor(() => expect(api.getEvent).toHaveBeenCalledTimes(1))
  })
})

describe('the owner bar and panel', () => {
  it('opens from the bar, in its own chunk, and says which group is which', async () => {
    renderWall({ getEvent: vi.fn(async () => asOwner()) })

    await userEvent.click(await barButton(fr.wall.panel.open))

    expect(await screen.findByRole('dialog', { name: panelLabel })).toBeVisible()
    expect(screen.getByText(fr.wall.panel.forAll)).toBeVisible()
    expect(screen.getByText(fr.wall.panel.thisScreen)).toBeVisible()
  })

  it('opens with R', async () => {
    renderWall({ getEvent: vi.fn(async () => asOwner()) })
    await barButton(fr.wall.panel.open)

    await userEvent.keyboard('r')

    expect(await screen.findByRole('dialog', { name: panelLabel })).toBeVisible()
  })

  it('lists R in the shortcuts help for the owner', async () => {
    renderWall({ getEvent: vi.fn(async () => asOwner()) })
    await barButton(fr.wall.panel.open)

    await userEvent.keyboard('?')

    expect(await screen.findByRole('dialog', { name: fr.wall.shortcuts })).toHaveTextContent(
      fr.wall.panel.openHint,
    )
  })

  it('closes on Escape without hiding the QR card, and gives the focus back to the button', async () => {
    renderWall({ getEvent: vi.fn(async () => asOwner()) })
    const opener = await barButton(fr.wall.panel.open)
    await userEvent.keyboard('r')
    await screen.findByRole('dialog', { name: panelLabel })

    await userEvent.keyboard('{Escape}')

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: panelLabel })).not.toBeInTheDocument(),
    )
    expect(screen.getByText('H7K2QM')).toBeVisible()
    expect(opener).toHaveFocus()
  })

  it('closes on Escape from the wall too, when no control has focus, and still keeps the QR', async () => {
    renderWall({ getEvent: vi.fn(async () => asOwner()) })
    await barButton(fr.wall.panel.open)
    await userEvent.keyboard('r')
    await screen.findByRole('dialog', { name: panelLabel })
    act(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    })

    await userEvent.keyboard('{Escape}')

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: panelLabel })).not.toBeInTheDocument(),
    )
    expect(screen.getByText('H7K2QM')).toBeVisible()
  })

  it('closes by itself after a minute with nobody touching it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    renderWall({ getEvent: vi.fn(async () => asOwner()) })
    await userEvent.click(await barButton(fr.wall.panel.open))
    await screen.findByRole('dialog', { name: panelLabel })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(PANEL_IDLE_MS - 1_000)
    })
    expect(screen.getByRole('dialog', { name: panelLabel })).toBeVisible()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000)
    })
    expect(screen.queryByRole('dialog', { name: panelLabel })).not.toBeInTheDocument()
  })

  it('pauses and resumes this screen from the bar', async () => {
    renderWall({ getEvent: vi.fn(async () => asOwner()) })

    await userEvent.click(await barButton(fr.wall.panel.pause))
    expect(screen.getByText(fr.wall.paused)).toBeVisible()

    await userEvent.click(await barButton(fr.wall.panel.resume))
    expect(screen.queryByText(fr.wall.paused)).not.toBeInTheDocument()
  })
})

describe('what the panel writes', () => {
  const open = async () => {
    await userEvent.click(await barButton(fr.wall.panel.open))
    await screen.findByRole('dialog', { name: panelLabel })
  }

  it('sends only the field that changed, once, after the debounce, and says it is saved', async () => {
    const updated = anEventDto({ settings: eventSettings({ wallLanguage: 'de' }) })
    const api = renderWall({
      getEvent: vi.fn(async () => asOwner()),
      updateSettings: vi.fn(async () => updated),
    })
    await open()

    await userEvent.selectOptions(screen.getByLabelText(fr.admin.wallLanguage), 'en')
    await userEvent.selectOptions(screen.getByLabelText(fr.admin.wallLanguage), 'de')

    expect(screen.getByLabelText(fr.admin.wallLanguage)).toHaveValue('de')
    expect(api.updateSettings).not.toHaveBeenCalled()
    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledTimes(1), {
      timeout: SAVE_DEBOUNCE_MS * 4,
    })
    expect(api.updateSettings).toHaveBeenCalledWith('camille-et-sacha', { wallLanguage: 'de' })
    expect(await screen.findByText(fr.wall.panel.saved)).toBeVisible()
  })

  it('goes back to the saved value and says why when the server refuses', async () => {
    const api = renderWall({
      getEvent: vi.fn(async () => asOwner()),
      updateSettings: vi.fn(async () => {
        throw new ApiError(500, 'unknown')
      }),
    })
    await open()

    await userEvent.selectOptions(screen.getByLabelText(fr.admin.wallLanguage), 'it')

    expect(await screen.findByRole('alert')).toHaveTextContent(fr.wall.panel.saveFailed)
    expect(api.updateSettings).toHaveBeenCalledTimes(1)
    expect(screen.getByLabelText(fr.admin.wallLanguage)).toHaveValue('fr')
  })

  it('tells an expired session apart, with the way back in', async () => {
    renderWall({
      getEvent: vi.fn(async () => asOwner()),
      updateSettings: vi.fn(async () => unauthenticated()),
    })
    await open()

    await userEvent.selectOptions(screen.getByLabelText(fr.admin.wallLanguage), 'it')

    expect(await screen.findByRole('alert')).toHaveTextContent(fr.wall.panel.sessionExpired)
    expect(screen.getByRole('link', { name: fr.wall.panel.signIn })).toBeVisible()
  })

  it('writes the guestbook switch alone', async () => {
    const api = renderWall({
      getEvent: vi.fn(async () =>
        anEventDto({ settings: eventSettings({ allowGuestbook: true }) }),
      ),
    })
    await open()

    await userEvent.click(screen.getByLabelText(fr.admin.guestbookOnWall))

    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledTimes(1))
    expect(api.updateSettings).toHaveBeenCalledWith('camille-et-sacha', { guestbookOnWall: false })
  })

  it('writes the sound keys alone, and shows this screen as muted until it is activated (spec 12)', async () => {
    const api = renderWall({
      getEvent: vi.fn(async () => asOwner()),
      wall: vi.fn(async () =>
        aWallResponse({
          items: [aWallItem()],
          sound: { enabled: true, tone: 'chime', volume: 50 },
        }),
      ),
    })
    await open()

    expect(screen.getByText(fr.wall.panel.soundScreenOff)).toBeVisible()
    await userEvent.click(screen.getByRole('radio', { name: fr.admin.wallSound.toneNames.bell }))

    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledTimes(1))
    expect(api.updateSettings).toHaveBeenCalledWith('camille-et-sacha', {
      wall: { soundTone: 'bell' },
    })
  })

  it('writes the ambiance with the other theme choices, and links to the custom one', async () => {
    const api = renderWall({ getEvent: vi.fn(async () => asOwner()) })
    await open()

    await userEvent.click(
      screen.getByRole('radio', { name: fr.admin.themeAmbianceNames.guinguette }),
    )

    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledTimes(1))
    const sent = vi.mocked(api.updateSettings).mock.calls[0]?.[1]
    expect(sent?.theme?.ambiance).toBe('guinguette')
    expect(sent).not.toHaveProperty('wallLanguage')
    expect(screen.getByRole('link', { name: fr.admin.customAmbianceCreate })).toBeVisible()
  })

  it('leaves « Sur mesure » with a colour every ambiance accepts (spec 54, 1.7)', async () => {
    const custom = { ground: 'dark' as const, groundHue: 40, faces: 'noces' as const }
    const api = renderWall({
      getEvent: vi.fn(async () =>
        anEventDto({
          settings: eventSettings({
            theme: { ...DEFAULT_EVENT_THEME, ambiance: 'custom', custom, accentHue: 40 },
          }),
        }),
      ),
    })
    await open()

    await userEvent.click(
      screen.getByRole('radio', { name: fr.admin.themeAmbianceNames.guinguette }),
    )

    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledTimes(1))
    const sent = vi.mocked(api.updateSettings).mock.calls[0]?.[1]
    expect(sent?.theme).toEqual({ ...DEFAULT_EVENT_THEME, ambiance: 'guinguette', accentHue: 345 })
  })

  it('shows a refused save above the sections, outside what scrolls (spec 54, 1.7)', async () => {
    renderWall({
      getEvent: vi.fn(async () => asOwner()),
      updateSettings: vi.fn(async () => {
        throw new ApiError(400, 'eventTheme.accentTooCloseToStatus')
      }),
    })
    await open()

    await userEvent.click(
      screen.getByRole('radio', { name: fr.admin.themeAmbianceNames.guinguette }),
    )

    const alert = await screen.findByRole('alert')
    const jump = screen.getByRole('navigation', { name: fr.wall.panel.sectionJump })
    // Between the header and the section buttons: neither scrolls with the drawer.
    expect(alert.nextElementSibling).toBe(jump)
  })

  it('judges the seasons on the event date: Halloween is folded in December, not on 31 October', async () => {
    const folded = async (startsAt: string) => {
      renderWall({ getEvent: vi.fn(async () => ({ ...asOwner(), startsAt })) })
      await open()
      const radio = screen.getByRole('radio', {
        name: fr.admin.themeAmbianceNames.sortilege,
        hidden: true,
      })
      const group = Array.from(document.querySelectorAll('details')).find((details) =>
        /Hors saison/.test(details.querySelector('summary')?.textContent ?? ''),
      )
      return group?.contains(radio) ?? false
    }

    expect(await folded('2026-12-12T12:00:00.000Z')).toBe(true)
    cleanup()
    expect(await folded('2026-10-31T12:00:00.000Z')).toBe(false)
  })

  it('never offers moderation, retention or guest rights', async () => {
    renderWall({ getEvent: vi.fn(async () => asOwner()) })
    await open()

    for (const label of [
      fr.admin.moderationMode,
      fr.admin.retention,
      fr.admin.allowCaptions,
      fr.admin.allowReactions,
      fr.admin.allowClips,
      fr.admin.maxPhotosPerGuest,
    ]) {
      expect(screen.queryByLabelText(label)).not.toBeInTheDocument()
    }
  })
})

describe('layout and rhythm (spec 13, PR 3)', () => {
  const open = async () => {
    await userEvent.click(await barButton(fr.wall.panel.open))
    await screen.findByRole('dialog', { name: panelLabel })
  }
  const layoutOf = () =>
    document.querySelector('[data-wall-layout]')?.getAttribute('data-wall-layout')

  it('shows the layout the host chose for the event, and lets this screen own key beat it', async () => {
    renderWall({
      wall: vi.fn(async () =>
        aWallResponse({ items: [aWallItem()], layout: 'polaroid', layoutChosen: true }),
      ),
      getEvent: vi.fn(async () => asOwner()),
    })
    await barButton(fr.wall.panel.open)
    expect(layoutOf()).toBe('polaroid')

    await userEvent.keyboard('l')
    expect(layoutOf()).toBe('filmstrip')
    await open()
    expect(screen.getByRole('status')).toHaveTextContent('Pellicule')

    await userEvent.click(screen.getByRole('button', { name: fr.wall.panel.backToEvent }))
    expect(layoutOf()).toBe('polaroid')
    expect(
      screen.queryByRole('button', { name: fr.wall.panel.backToEvent }),
    ).not.toBeInTheDocument()
  })

  it('sends one request holding both keys the host changed, and nothing else of the wall group', async () => {
    const api = renderWall({ getEvent: vi.fn(async () => asOwner()) })
    await open()

    await userEvent.click(screen.getByRole('radio', { name: fr.wall.layoutNames.mosaic }))
    await userEvent.click(screen.getByRole('radio', { name: fr.wall.panel.summaryRhythm(12) }))

    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledTimes(1))
    expect(api.updateSettings).toHaveBeenCalledWith('camille-et-sacha', {
      wall: { layout: 'mosaic', slideIntervalMs: 12_000 },
    })
  })

  it('sends only the rhythm when only the rhythm changed', async () => {
    const api = renderWall({ getEvent: vi.fn(async () => asOwner()) })
    await open()

    await userEvent.click(screen.getByRole('radio', { name: fr.wall.panel.summaryRhythm(4) }))

    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledTimes(1))
    expect(api.updateSettings).toHaveBeenCalledWith('camille-et-sacha', {
      wall: { slideIntervalMs: 4_000 },
    })
  })
})

describe('fresh photos first and tilt (spec 13, PR 4)', () => {
  it('writes each switch alone, from the panel', async () => {
    const api = renderWall({ getEvent: vi.fn(async () => asOwner()) })
    await userEvent.click(await barButton(fr.wall.panel.open))
    await screen.findByRole('dialog', { name: panelLabel })

    await userEvent.click(screen.getByLabelText(fr.admin.wallDisplay.tilt))
    await userEvent.click(screen.getByLabelText(fr.admin.wallDisplay.freshLane))

    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledTimes(1))
    expect(api.updateSettings).toHaveBeenCalledWith('camille-et-sacha', {
      wall: { tilt: false, freshLane: false },
    })
  })

  it('lays the prints flat on the wall when the event turned the tilt off', async () => {
    renderWall({
      wall: vi.fn(async () =>
        aWallResponse({
          items: [aWallItem(), aWallItem({ id: 'photo-2' })],
          layout: 'polaroid',
          layoutChosen: true,
          tilt: false,
        }),
      ),
    })

    const prints = await screen.findAllByTestId('wall-slide')
    for (const print of prints) {
      expect(print.style.getPropertyValue('--wall-tilt')).toBe('0deg')
    }
  })
})

describe('the send time under a photo (spec 13, PR 5)', () => {
  it('prints it in the caption only when the event turned it on', async () => {
    const photo = aWallItem({ caption: 'Les mariés', createdAt: new Date().toISOString() })
    const { unmount } = renderWithProviders(<WallPage />, {
      api: fakeApi({
        wall: vi.fn(async () => aWallResponse({ items: [photo], showTime: true })),
      }),
      route: ROUTE,
      path: PATH,
    })

    expect(await screen.findByText(/^\d{2}:\d{2}$/)).toBeVisible()
    unmount()

    renderWithProviders(<WallPage />, {
      api: fakeApi({
        wall: vi.fn(async () => aWallResponse({ items: [photo], showTime: false })),
      }),
      route: ROUTE,
      path: PATH,
    })
    await screen.findByText('Les mariés')
    expect(screen.queryByText(/^\d{2}:\d{2}$/)).not.toBeInTheDocument()
  })

  it('writes the switch alone from the panel', async () => {
    const api = renderWall({ getEvent: vi.fn(async () => asOwner()) })
    await userEvent.click(await barButton(fr.wall.panel.open))
    await screen.findByRole('dialog', { name: panelLabel })

    await userEvent.click(screen.getByLabelText(fr.admin.wallDisplay.showTime))

    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledTimes(1))
    expect(api.updateSettings).toHaveBeenCalledWith('camille-et-sacha', {
      wall: { showTime: true },
    })
  })
})

describe('the mixed wall row (spec 09, PR D)', () => {
  it('shows the switch off with no durations, and writes the switch alone', async () => {
    const api = renderWall({ getEvent: vi.fn(async () => asOwner()) })
    await userEvent.click(await barButton(fr.wall.panel.open))
    await screen.findByRole('dialog', { name: panelLabel })
    expect(screen.getByLabelText(fr.admin.wallDisplay.mixed)).not.toBeChecked()
    expect(screen.queryByLabelText(fr.admin.wallDisplay.mixedWall)).toBeNull()

    await userEvent.click(screen.getByLabelText(fr.admin.wallDisplay.mixed))

    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledTimes(1))
    expect(api.updateSettings).toHaveBeenCalledWith('camille-et-sacha', {
      wall: { mixedEnabled: true },
    })
  })

  it('writes one duration alone, once the mode is on', async () => {
    const api = renderWall({
      getEvent: vi.fn(async () =>
        anEventDto({ role: 'owner', settings: eventSettings({ wall: { mixedEnabled: true } }) }),
      ),
    })
    await userEvent.click(await barButton(fr.wall.panel.open))
    await screen.findByRole('dialog', { name: panelLabel })

    await userEvent.selectOptions(screen.getByLabelText(fr.admin.wallDisplay.mixedSlideshow), '120')

    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledTimes(1))
    expect(api.updateSettings).toHaveBeenLastCalledWith('camille-et-sacha', {
      wall: { mixedSlideshowSeconds: 120 },
    })
  })
})

describe('the « À l’écran » section (spec 11)', () => {
  it('writes the counter and the new-photo switches, each off until the owner turns it on', async () => {
    const api = renderWall({ getEvent: vi.fn(async () => asOwner()) })
    await userEvent.click(await barButton(fr.wall.panel.open))
    await screen.findByRole('dialog', { name: panelLabel })

    expect(screen.getByLabelText(fr.admin.wallDisplay.souvenirCounter)).not.toBeChecked()
    expect(screen.getByLabelText(fr.admin.wallDisplay.newPhotoSignal)).not.toBeChecked()
    await userEvent.click(screen.getByLabelText(fr.admin.wallDisplay.souvenirCounter))
    await userEvent.click(screen.getByLabelText(fr.admin.wallDisplay.newPhotoSignal))

    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledTimes(1))
    expect(api.updateSettings).toHaveBeenCalledWith('camille-et-sacha', {
      wall: { souvenirCounter: true, newPhotoSignal: true },
    })
  })
})

describe('the QR code section (spec 14)', () => {
  const open = async () => {
    await userEvent.click(await barButton(fr.wall.panel.open))
    await screen.findByRole('dialog', { name: panelLabel })
  }

  it('is the third section, named QR code', async () => {
    renderWall({ getEvent: vi.fn(async () => asOwner()) })
    await open()

    const titles = Array.from(document.querySelectorAll('details > summary strong')).map(
      (summary) => summary.textContent,
    )
    expect(titles.indexOf(fr.wall.panel.sectionQr)).toBe(2)
  })

  it('writes the size from the slider and from a mark, each alone', async () => {
    const api = renderWall({ getEvent: vi.fn(async () => asOwner()) })
    await open()

    fireEvent.change(screen.getByLabelText(new RegExp(fr.admin.wallDisplay.qrSize)), {
      target: { value: '1.25' },
    })
    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledTimes(1))
    expect(api.updateSettings).toHaveBeenLastCalledWith('camille-et-sacha', {
      wall: { qrScale: 1.25 },
    })

    await userEvent.click(screen.getByRole('button', { name: fr.admin.wallDisplay.qrSizeLarge }))
    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledTimes(2))
    expect(api.updateSettings).toHaveBeenLastCalledWith('camille-et-sacha', {
      wall: { qrScale: 1.3 },
    })
  })

  it('writes the corner and the switch', async () => {
    const api = renderWall({ getEvent: vi.fn(async () => asOwner()) })
    await open()

    await userEvent.click(screen.getByLabelText(fr.admin.wallDisplay.qrCorners['top-start']))
    await userEvent.click(screen.getByLabelText(fr.admin.wallDisplay.qrVisible))

    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledTimes(1))
    expect(api.updateSettings).toHaveBeenCalledWith('camille-et-sacha', {
      wall: { qrPlacement: 'top-start', qrVisible: false },
    })
  })

  it('writes the QR alone', async () => {
    const api = renderWall({ getEvent: vi.fn(async () => asOwner()) })
    await open()

    await userEvent.click(screen.getByLabelText(fr.admin.wallDisplay.qrOnly))

    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledTimes(1))
    expect(api.updateSettings).toHaveBeenCalledWith('camille-et-sacha', {
      wall: { qrOnly: false },
    })
  })
})

describe('the photo challenge, from the panel (spec 10, PR 5)', () => {
  const missions = [
    {
      id: 'm1',
      prompt: 'un selfie avec votre voisin',
      scope: 'guest' as const,
      achieved: false,
      publishedPhotos: 0,
      completedByGuests: 0,
    },
  ]

  const openPanel = async (overrides: Parameters<typeof fakeApi>[0] = {}) => {
    const api = renderWall({
      getEvent: vi.fn(async () => asOwner()),
      listMissions: vi.fn(async () => ({ items: missions })),
      ...overrides,
    })
    await userEvent.click(await barButton(fr.wall.panel.open))
    await screen.findByRole('dialog', { name: panelLabel })
    return api
  }

  it('has a section "Défi photo" that launches the idea taken for two minutes', async () => {
    const startChallenge = vi.fn(async () => ({
      id: 'c1',
      missionId: 'm1',
      prompt: 'un selfie avec votre voisin',
      startedAt: new Date().toISOString(),
      endsAt: new Date().toISOString(),
      state: 'running' as const,
    }))
    await openPanel({ startChallenge })

    expect(screen.getByText(fr.challenge.title, { selector: 'summary strong' })).toBeVisible()
    await userEvent.click(await screen.findByRole('button', { name: fr.challenge.ideas[0] }))
    const launch = screen.getByRole('button', { name: fr.challenge.launch })
    await waitFor(() => expect(launch).toBeEnabled())
    await userEvent.click(launch)

    expect(startChallenge).toHaveBeenCalledWith('camille-et-sacha', {
      prompt: fr.challenge.ideas[0],
      durationSeconds: 120,
    })
  })

  it('says the server refusal in the panel, which has no toaster', async () => {
    const startChallenge = vi.fn(async () => {
      throw new ApiError(409, 'challenge.alreadyRunning')
    })
    await openPanel({ startChallenge })

    await userEvent.click(await screen.findByRole('button', { name: fr.challenge.ideas[0] }))
    await userEvent.click(screen.getByRole('button', { name: fr.challenge.launch }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      fr.errors['challenge.alreadyRunning'],
    )
  })

  it('does not exist for a moderator, who launches from the console', async () => {
    const api = renderWall({ getEvent: vi.fn(async () => anEventDto({ role: 'moderator' })) })
    await screen.findByTestId('wall-slide')
    await waitFor(() => expect(api.getEvent).toHaveBeenCalled())

    await userEvent.keyboard('r')

    expect(screen.queryByText(fr.challenge.launch)).not.toBeInTheDocument()
  })
})

describe('the announcements, from the panel (spec 21, PR 4)', () => {
  const openPanel = async (overrides: Parameters<typeof fakeApi>[0] = {}) => {
    const api = renderWall({ getEvent: vi.fn(async () => asOwner()), ...overrides })
    await userEvent.click(await barButton(fr.wall.panel.open))
    await screen.findByRole('dialog', { name: panelLabel })
    return api
  }

  it('has a section "Annonces" that launches the text typed, as a card, now', async () => {
    const createAnnouncement = vi.fn(async () => ({ announcement: anAnnouncement() }))
    await openPanel({ createAnnouncement })

    expect(screen.getByText(fr.announcement.title, { selector: 'summary strong' })).toBeVisible()
    await userEvent.type(await screen.findByLabelText(fr.announcement.text), 'Le gâteau arrive')
    await userEvent.click(screen.getByRole('button', { name: fr.announcement.launchNow }))

    expect(createAnnouncement).toHaveBeenCalledWith('camille-et-sacha', {
      text: 'Le gâteau arrive',
      kind: 'fullscreen',
      durationSeconds: 30,
    })
  })

  it('says the server refusal in the panel, which has no toaster', async () => {
    const createAnnouncement = vi.fn(async () => {
      throw new ApiError(409, 'announcement.showing')
    })
    await openPanel({ createAnnouncement })

    await userEvent.type(await screen.findByLabelText(fr.announcement.text), 'Le gâteau arrive')
    await userEvent.click(screen.getByRole('button', { name: fr.announcement.launchNow }))

    expect(await screen.findByRole('alert')).toHaveTextContent(fr.errors['announcement.showing'])
  })

  it('does not exist for a moderator, who uses the event page', async () => {
    const api = renderWall({ getEvent: vi.fn(async () => anEventDto({ role: 'moderator' })) })
    await screen.findByTestId('wall-slide')
    await waitFor(() => expect(api.getEvent).toHaveBeenCalled())

    await userEvent.keyboard('r')

    expect(screen.queryByText(fr.announcement.launchNow)).not.toBeInTheDocument()
  })
})

describe('the drawer (spec 17)', () => {
  const open = async () => {
    await userEvent.click(await barButton(fr.wall.panel.open))
    await screen.findByRole('dialog', { name: panelLabel })
  }

  it('says the current value of each section under its title', async () => {
    renderWall({ getEvent: vi.fn(async () => asOwner()) })
    await open()

    const heads = Array.from(document.querySelectorAll('details > summary')).map(
      (summary) => summary.textContent ?? '',
    )
    expect(heads.find((head) => head.startsWith(fr.wall.panel.sectionQr))).toContain(
      fr.admin.wallDisplay.qrCorners['bottom-end'],
    )
  })

  it('has one button per section in its jump row, named like the section', async () => {
    renderWall({ getEvent: vi.fn(async () => asOwner()) })
    await open()

    const jump = screen.getByRole('navigation', { name: fr.wall.panel.sectionJump })
    const names = within(jump)
      .getAllByRole('button')
      .map((button) => button.getAttribute('aria-label'))
    expect(names).toEqual([
      fr.wall.panel.sectionDisplay,
      fr.wall.panel.sectionAmbiance,
      fr.wall.panel.sectionQr,
      fr.admin.wallDisplay.onScreen,
      fr.challenge.title,
      fr.announcement.title,
      fr.admin.wallSound.title,
    ])
  })

  it('opens a section from its button in the row', async () => {
    renderWall({ getEvent: vi.fn(async () => asOwner()) })
    await open()
    const section = document.querySelector<HTMLDetailsElement>('#wall-panel-section-sound')
    if (section === null) throw new Error('no sound section')
    section.open = false

    const jump = screen.getByRole('navigation', { name: fr.wall.panel.sectionJump })
    await userEvent.click(within(jump).getByRole('button', { name: fr.admin.wallSound.title }))

    expect(section.open).toBe(true)
  })

  it('draws the layouts as tiles: one radio per layout, the event’s own choice checked', async () => {
    renderWall({
      wall: vi.fn(async () =>
        aWallResponse({ items: [aWallItem()], layout: 'polaroid', layoutChosen: true }),
      ),
      getEvent: vi.fn(async () =>
        anEventDto({ role: 'owner', settings: eventSettings({ wall: { layout: 'polaroid' } }) }),
      ),
    })
    await open()

    const group = screen.getByRole('group', { name: fr.admin.wallDisplay.layout })
    expect(within(group).getAllByRole('radio')).toHaveLength(8)
    expect(within(group).getByRole('radio', { name: fr.wall.layoutNames.polaroid })).toBeChecked()
  })

  it('moves the QR card on the miniature from the corner radios, one key at a time', async () => {
    const api = renderWall({ getEvent: vi.fn(async () => asOwner()) })
    await open()

    await userEvent.click(
      screen.getByRole('radio', { name: fr.admin.wallDisplay.qrCorners['top-start'] }),
    )

    expect(document.querySelector('[aria-hidden="true"][data-corner="top-start"]')).not.toBeNull()
    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledTimes(1))
    expect(api.updateSettings).toHaveBeenCalledWith('camille-et-sacha', {
      wall: { qrPlacement: 'top-start' },
    })
  })

  it('gives each tone a play button named after it', async () => {
    renderWall({ getEvent: vi.fn(async () => asOwner()) })
    await open()

    expect(
      screen.getByRole('button', {
        name: fr.admin.wallSound.tonePlay(fr.admin.wallSound.toneNames.bell),
      }),
    ).toBeVisible()
  })
})

describe('the mouse arrow while the owner uses the drawer', () => {
  const theWall = (): HTMLElement => {
    const el = document.querySelector('[data-wall-layout]')
    if (!(el instanceof HTMLElement)) throw new Error('the wall named no layout')
    return el
  }
  const advance = (ms: number) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms)
    })

  it('stays on screen while the drawer is open, however long the owner reads it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    renderWall({ getEvent: vi.fn(async () => asOwner()) })
    await userEvent.click(await barButton(fr.wall.panel.open))
    const dialog = await screen.findByRole('dialog', { name: panelLabel })

    await advance(CURSOR_IDLE_MS + 500)
    expect(theWall()).not.toHaveAttribute('data-idle')

    fireEvent.pointerMove(dialog)
    await advance(CURSOR_IDLE_MS + 500)
    expect(theWall()).not.toHaveAttribute('data-idle')
  })

  it('counts a move over the drawer as a move: the count restarts when the drawer closes', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    renderWall({ getEvent: vi.fn(async () => asOwner()) })
    await userEvent.click(await barButton(fr.wall.panel.open))
    const dialog = await screen.findByRole('dialog', { name: panelLabel })

    await advance(CURSOR_IDLE_MS + 500)
    fireEvent.pointerMove(dialog)
    await advance(1_000)
    await userEvent.keyboard('{Escape}')
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: panelLabel })).not.toBeInTheDocument(),
    )

    expect(theWall()).not.toHaveAttribute('data-idle')
    await advance(CURSOR_IDLE_MS)
    expect(theWall()).toHaveAttribute('data-idle', 'true')
  })

  it('still leaves the photo after three still seconds with the drawer shut', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    renderWall({ getEvent: vi.fn(async () => asOwner()) })
    await screen.findByTestId('wall-slide')

    await advance(CURSOR_IDLE_MS + 500)

    expect(theWall()).toHaveAttribute('data-idle', 'true')
  })
})

describe('the wall remote’s pause, from the projector (spec 40)', () => {
  const paused = () =>
    aWallResponse({
      items: [aWallItem()],
      remote: { paused: true, featured: null, qrHiddenUntil: null, moment: null },
    })

  it('tells the owner the pause comes from the remote, and lifts it for every screen', async () => {
    const api = renderWall({
      wall: vi.fn(async () => paused()),
      getEvent: vi.fn(async () => asOwner()),
    })
    await userEvent.click(await barButton(fr.wall.panel.open))
    const dialog = await screen.findByRole('dialog', { name: panelLabel })

    expect(within(dialog).getByText(fr.wall.panel.remotePaused)).toBeVisible()
    await userEvent.click(within(dialog).getByRole('button', { name: fr.wall.panel.resumeAll }))

    expect(api.resumeWallRemote).toHaveBeenCalledWith('camille-et-sacha')
  })

  it('does not offer the button to a screen that is not remotely paused', async () => {
    renderWall({ getEvent: vi.fn(async () => asOwner()) })
    await userEvent.click(await barButton(fr.wall.panel.open))
    const dialog = await screen.findByRole('dialog', { name: panelLabel })

    expect(within(dialog).queryByText(fr.wall.panel.remotePaused)).not.toBeInTheDocument()
    expect(
      within(dialog).queryByRole('button', { name: fr.wall.panel.resumeAll }),
    ).not.toBeInTheDocument()
  })

  it('says the reason when the server refuses', async () => {
    renderWall({
      wall: vi.fn(async () => paused()),
      getEvent: vi.fn(async () => asOwner()),
      resumeWallRemote: vi.fn(async () => {
        throw new ApiError(409, 'wallRemote.eventNotOpen')
      }),
    })
    await userEvent.click(await barButton(fr.wall.panel.open))
    const dialog = await screen.findByRole('dialog', { name: panelLabel })

    await userEvent.click(within(dialog).getByRole('button', { name: fr.wall.panel.resumeAll }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'La télécommande sert pendant l’évènement.',
    )
  })

  it('names the remote pause in the help and gives the owner the button there too', async () => {
    const api = renderWall({
      wall: vi.fn(async () => paused()),
      getEvent: vi.fn(async () => asOwner()),
    })
    await barButton(fr.wall.panel.open)
    await userEvent.keyboard('?')
    const help = await screen.findByRole('dialog', { name: fr.wall.shortcuts })

    expect(help.textContent).toContain(fr.wall.panel.remotePausedHint)
    await userEvent.click(within(help).getByRole('button', { name: fr.wall.panel.resumeAll }))

    expect(api.resumeWallRemote).toHaveBeenCalledWith('camille-et-sacha')
  })

  it('gives a guest’s help the line and no button', async () => {
    renderWall({
      wall: vi.fn(async () => paused()),
      getEvent: vi.fn(async () => unauthenticated()),
    })
    await screen.findByTestId('wall-slide')
    await userEvent.keyboard('?')
    const help = await screen.findByRole('dialog', { name: fr.wall.shortcuts })

    expect(help.textContent).toContain(fr.wall.panel.remotePausedHint)
    expect(
      within(help).queryByRole('button', { name: fr.wall.panel.resumeAll }),
    ).not.toBeInTheDocument()
  })
})

describe('WallPanel, the moment setting of the ambiance section', () => {
  const open = async () => {
    await userEvent.click(await barButton(fr.wall.panel.open))
    await screen.findByRole('dialog', { name: panelLabel })
  }

  it('offers it for an ambiance with a moment and saves the switch alone', async () => {
    const api = renderWall({
      getEvent: vi.fn(async () =>
        anEventDto({
          role: 'owner',
          settings: eventSettings({ theme: { ...DEFAULT_EVENT_THEME, ambiance: 'sortilege' } }),
        }),
      ),
    })
    await open()

    expect(screen.getByText(fr.admin.appearance.moment.sentences.halloween(13))).toBeVisible()
    await userEvent.click(screen.getByRole('checkbox', { name: fr.admin.appearance.moment.title }))

    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledTimes(1))
    expect(api.updateSettings).toHaveBeenCalledWith('camille-et-sacha', {
      wall: { momentEnabled: false },
    })
  })

  it('offers nothing for the EventSlide ambiance', async () => {
    renderWall({ getEvent: vi.fn(async () => asOwner()) })
    await open()
    expect(screen.queryByRole('checkbox', { name: fr.admin.appearance.moment.title })).toBeNull()
  })
})
