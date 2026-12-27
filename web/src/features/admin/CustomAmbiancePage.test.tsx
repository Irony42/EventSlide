import { describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { CustomAmbiancePage } from './CustomAmbiancePage'
import { ApiError } from '../../lib/http'
import { fr } from '../../lib/i18n/fr'
import {
  anEventDto,
  eventSettings,
  fakeApi,
  renderWithProviders,
} from '../../testing/renderWithProviders'
import { DEFAULT_EVENT_THEME } from '../../design-system/eventTheme'
import type { Api } from '../../lib/api/client'
import type { EventDto, EventThemeDto } from '../../lib/api/dto'

const CUSTOM_THEME: EventThemeDto = {
  ...DEFAULT_EVENT_THEME,
  ambiance: 'custom',
  custom: { ground: 'light', groundHue: 40, faces: 'noces' },
}

const eventWith = (theme: EventThemeDto, overrides: Partial<EventDto> = {}): EventDto =>
  anEventDto({ settings: eventSettings({ theme }), ...overrides })

const renderPage = (api: Api) =>
  renderWithProviders(<CustomAmbiancePage />, {
    api,
    route: '/admin/events/camille-et-sacha/settings/ambiance',
    path: '/admin/events/:slug/settings/ambiance',
  })

const wallFrame = () => document.querySelector<HTMLElement>('[data-template-preview="wall"]')
const phoneFrame = () => document.querySelector<HTMLElement>('[data-template-preview="guest"]')

describe('CustomAmbiancePage', () => {
  it('shows the values the event already holds, in the controls and in both frames', async () => {
    renderPage(fakeApi({ getEvent: vi.fn(async () => eventWith(CUSTOM_THEME)) }))

    expect(
      await screen.findByRole('radio', { name: fr.admin.customGroundNames.light }),
    ).toBeChecked()
    expect(screen.getByLabelText(fr.admin.customGroundHue)).toHaveValue('40')
    expect(screen.getByRole('radio', { name: fr.admin.themeAmbianceNames.noces })).toBeChecked()
    for (const frame of [wallFrame(), phoneFrame()]) {
      expect(frame).toHaveAttribute('data-event-ambiance', 'custom')
      expect(frame).toHaveAttribute('data-ambiance-ground', 'light')
      expect(frame).toHaveAttribute('data-ambiance-faces', 'noces')
    }
    expect(wallFrame()?.style.getPropertyValue('--ground-hue')).toBe('40deg')
  })

  it('draws the previews as frames of their own, so the draft never dresses the page', async () => {
    renderPage(fakeApi({ getEvent: vi.fn(async () => eventWith(CUSTOM_THEME)) }))
    await screen.findByRole('heading', { name: fr.admin.customAmbianceTitle })

    expect(wallFrame()).not.toBeNull()
    expect(phoneFrame()).not.toBeNull()
    // Neither frame is announced: they are an illustration of two other screens.
    expect(wallFrame()?.closest('[aria-hidden="true"]')).not.toBeNull()
    expect(phoneFrame()).toHaveAttribute('aria-hidden', 'true')
    // The real join card is in the wall frame, with the event's own QR.
    expect(wallFrame()?.querySelector('svg')).not.toBeNull()
  })

  it('moves the previews as soon as the polarity or an angle changes, and saves nothing', async () => {
    const api = fakeApi({ getEvent: vi.fn(async () => eventWith(CUSTOM_THEME)) })
    renderPage(api)
    await screen.findByRole('heading', { name: fr.admin.customAmbianceTitle })

    await userEvent.click(screen.getByRole('radio', { name: fr.admin.customGroundNames.dark }))
    fireEvent.change(screen.getByLabelText(fr.admin.customGroundHue), { target: { value: '200' } })
    fireEvent.change(screen.getByLabelText(fr.admin.customAccentHue), { target: { value: '120' } })
    await userEvent.click(screen.getByRole('radio', { name: fr.admin.themeAmbianceNames.cabaret }))

    for (const frame of [wallFrame(), phoneFrame()]) {
      expect(frame).toHaveAttribute('data-ambiance-ground', 'dark')
      expect(frame).toHaveAttribute('data-ambiance-faces', 'cabaret')
      expect(frame?.style.getPropertyValue('--ground-hue')).toBe('200deg')
      expect(frame).toHaveAttribute('data-event-accent', '120')
    }
    expect(screen.getByText('200°')).toBeVisible()
    expect(api.updateSettings).not.toHaveBeenCalled()
  })

  it('renders each face in its own display face', async () => {
    renderPage(fakeApi({ getEvent: vi.fn(async () => eventWith(CUSTOM_THEME)) }))
    const cabaret = await screen.findByRole('radio', { name: fr.admin.themeAmbianceNames.cabaret })

    expect(cabaret.parentElement?.querySelector('[data-ambiance-faces="cabaret"]')).not.toBeNull()
  })

  it('lets nothing but the saved event’s marker dress the page: faces, swatch, presets', async () => {
    renderPage(fakeApi({ getEvent: vi.fn(async () => eventWith(DEFAULT_EVENT_THEME)) }))
    await screen.findByRole('radio', { name: fr.admin.themeAmbianceNames.cabaret })

    // tokens.css dresses the root through :root:has([data-ambiance-faces]:not([data-template-preview])),
    // so a sample of a face that is not marked as a preview would restyle the whole console.
    const dressing = [
      ...document.querySelectorAll(
        '[data-ambiance-faces], [data-event-ambiance], [data-ambiance-ground]',
      ),
    ].filter((element) => element.closest('[data-template-preview]') === null)
    expect(dressing).toEqual([])
  })

  it('saves ambiance custom with its object and the accent', async () => {
    const updateSettings = vi.fn(async (_slug: string, _settings: unknown) =>
      eventWith(CUSTOM_THEME),
    )
    const api = fakeApi({
      getEvent: vi.fn(async () => eventWith(DEFAULT_EVENT_THEME)),
      updateSettings,
    })
    renderPage(api)
    await screen.findByRole('heading', { name: fr.admin.customAmbianceTitle })

    await userEvent.click(screen.getByRole('radio', { name: fr.admin.customGroundNames.light }))
    fireEvent.change(screen.getByLabelText(fr.admin.customGroundHue), { target: { value: '90' } })
    await userEvent.click(screen.getByRole('radio', { name: fr.admin.themeAmbianceNames.riviera }))
    await userEvent.click(screen.getByRole('button', { name: fr.app.save }))

    await waitFor(() => expect(updateSettings).toHaveBeenCalledTimes(1))
    const sent = updateSettings.mock.calls[0]?.[1] as { theme: EventThemeDto }
    expect(sent.theme).toMatchObject({
      ambiance: 'custom',
      accentHue: DEFAULT_EVENT_THEME.accentHue,
      custom: { ground: 'light', groundHue: 90, faces: 'riviera' },
    })
    expect(sent.theme).not.toHaveProperty('groundUrl')
  })

  it('shows a refusal in words next to the button and keeps the draft as it was left', async () => {
    const updateSettings = vi.fn(async () => {
      throw new ApiError(422, 'eventTheme.accentUnreadable')
    })
    renderPage(fakeApi({ getEvent: vi.fn(async () => eventWith(CUSTOM_THEME)), updateSettings }))
    await screen.findByRole('heading', { name: fr.admin.customAmbianceTitle })

    fireEvent.change(screen.getByLabelText(fr.admin.customAccentHue), { target: { value: '125' } })
    await userEvent.click(screen.getByRole('button', { name: fr.app.save }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(fr.errors['eventTheme.accentUnreadable'])
    expect(alert).toHaveTextContent(fr.admin.customKept)
    // Not corrected: the slider and the preview still wear the refused angle.
    expect(screen.getByLabelText(fr.admin.customAccentHue)).toHaveValue('125')
    expect(wallFrame()).toHaveAttribute('data-event-accent', '125')
  })

  it('draws the swatch in the accent of the chosen polarity, not always the dark ground’s', async () => {
    renderPage(fakeApi({ getEvent: vi.fn(async () => eventWith(CUSTOM_THEME)) }))
    await screen.findByRole('heading', { name: fr.admin.customAmbianceTitle })
    const swatch = () =>
      document.querySelector<HTMLElement>(
        'span[data-template-preview="accent"][aria-hidden="true"]',
      )

    // tokens.css derives the accent per polarity on [data-event-ambiance='custom'][data-ambiance-ground].
    expect(swatch()).toHaveAttribute('data-event-ambiance', 'custom')
    expect(swatch()).toHaveAttribute('data-ambiance-ground', 'light')
    await userEvent.click(screen.getByRole('radio', { name: fr.admin.customGroundNames.dark }))
    expect(swatch()).toHaveAttribute('data-ambiance-ground', 'dark')
  })

  it.each([22, 155, 85])(
    'offers hue %i, a status-like colour, and sends it: a host-made theme answers to contrast only',
    async (hue) => {
      const updateSettings = vi.fn(async (_slug: string, _settings: unknown) =>
        eventWith(CUSTOM_THEME),
      )
      renderPage(fakeApi({ getEvent: vi.fn(async () => eventWith(CUSTOM_THEME)), updateSettings }))
      await screen.findByRole('heading', { name: fr.admin.customAmbianceTitle })

      fireEvent.change(screen.getByLabelText(fr.admin.customAccentHue), {
        target: { value: String(hue) },
      })

      expect(screen.getByRole('button', { name: fr.app.save })).toBeEnabled()
      expect(screen.queryByRole('alert')).toBeNull()
      await userEvent.click(screen.getByRole('button', { name: fr.app.save }))
      await waitFor(() => expect(updateSettings).toHaveBeenCalledTimes(1))
      expect((updateSettings.mock.calls[0]?.[1] as { theme: EventThemeDto }).theme.accentHue).toBe(
        hue,
      )
    },
  )

  it('can be read but not saved by a moderator', async () => {
    renderPage(
      fakeApi({ getEvent: vi.fn(async () => eventWith(CUSTOM_THEME, { role: 'moderator' })) }),
    )
    await screen.findByRole('heading', { name: fr.admin.customAmbianceTitle })

    expect(screen.getByText(fr.admin.settingsOwnerOnly)).toBeVisible()
    expect(screen.getByRole('button', { name: fr.app.save })).toBeDisabled()
  })

  describe('the way back goes to the appearance page, where « Sur mesure » is a card', () => {
    const renderBetween = (api: Api) =>
      renderWithProviders(
        <Routes>
          <Route path="/admin/events/:slug/settings/ambiance" element={<CustomAmbiancePage />} />
          <Route path="/admin/events/:slug/appearance" element={<p>the appearance page</p>} />
          <Route path="/admin/events/:slug/settings" element={<p>the settings page</p>} />
        </Routes>,
        { api, route: '/admin/events/camille-et-sacha/settings/ambiance' },
      )

    it('returns there once the ambiance is saved', async () => {
      const api = fakeApi({
        getEvent: vi.fn(async () => eventWith(CUSTOM_THEME)),
        updateSettings: vi.fn(async () => eventWith(CUSTOM_THEME)),
      })
      renderBetween(api)
      await screen.findByRole('heading', { name: fr.admin.customAmbianceTitle })

      await userEvent.click(screen.getByRole('button', { name: fr.app.save }))

      expect(await screen.findByText('the appearance page')).toBeVisible()
    })

    it('returns there when the host cancels, and saves nothing', async () => {
      const api = fakeApi({ getEvent: vi.fn(async () => eventWith(CUSTOM_THEME)) })
      renderBetween(api)
      await screen.findByRole('heading', { name: fr.admin.customAmbianceTitle })

      await userEvent.click(screen.getByRole('button', { name: fr.app.cancel }))

      expect(await screen.findByText('the appearance page')).toBeVisible()
      expect(api.updateSettings).not.toHaveBeenCalled()
    })
  })

  // Spec 55, 3.7: the previews change at once, so the host must be told that nothing is stored yet.
  describe('a change not saved yet', () => {
    const renderBetween = (api: Api) =>
      renderWithProviders(
        <Routes>
          <Route path="/admin/events/:slug/settings/ambiance" element={<CustomAmbiancePage />} />
          <Route path="/admin/events/:slug/appearance" element={<p>the appearance page</p>} />
        </Routes>,
        { api, route: '/admin/events/camille-et-sacha/settings/ambiance' },
      )
    const opened = async (
      api = fakeApi({ getEvent: vi.fn(async () => eventWith(CUSTOM_THEME)) }),
    ) => {
      renderBetween(api)
      await screen.findByRole('heading', { name: fr.admin.customAmbianceTitle })
      return api
    }
    const change = () =>
      fireEvent.change(screen.getByLabelText(fr.admin.customGroundHue), {
        target: { value: '200' },
      })
    const bar = () => screen.getByRole('button', { name: fr.app.save }).parentElement
    const unloadAsks = () => {
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      return event.defaultPrevented
    }

    it('holds Save at the foot of the screen only once something differs from what is stored', async () => {
      await opened()
      expect(bar()).not.toHaveAttribute('data-dirty')

      change()
      expect(bar()).toHaveAttribute('data-dirty', 'true')

      fireEvent.change(screen.getByLabelText(fr.admin.customGroundHue), { target: { value: '40' } })
      expect(bar()).not.toHaveAttribute('data-dirty')
    })

    it('asks before the page is closed or reloaded', async () => {
      await opened()
      expect(unloadAsks()).toBe(false)

      change()
      expect(unloadAsks()).toBe(true)
    })

    it('asks before Cancel drops it, and stays when the host says no', async () => {
      const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
      await opened()
      change()

      await userEvent.click(screen.getByRole('button', { name: fr.app.cancel }))

      expect(confirm).toHaveBeenCalledWith(fr.admin.customLeaveWarning)
      expect(screen.queryByText('the appearance page')).toBeNull()

      confirm.mockReturnValue(true)
      await userEvent.click(screen.getByRole('button', { name: fr.app.cancel }))
      expect(await screen.findByText('the appearance page')).toBeVisible()
      confirm.mockRestore()
    })

    it('leaves without a question once saved', async () => {
      const confirm = vi.spyOn(window, 'confirm')
      await opened(
        fakeApi({
          getEvent: vi.fn(async () => eventWith(CUSTOM_THEME)),
          updateSettings: vi.fn(async () => eventWith(CUSTOM_THEME)),
        }),
      )
      change()

      await userEvent.click(screen.getByRole('button', { name: fr.app.save }))

      expect(await screen.findByText('the appearance page')).toBeVisible()
      expect(confirm).not.toHaveBeenCalled()
      confirm.mockRestore()
    })
  })

  it('keeps its previews as they were: no logo, no message and no switch between the wall’s two moments', async () => {
    renderPage(fakeApi({ getEvent: vi.fn(async () => eventWith(CUSTOM_THEME)) }))
    await screen.findByRole('heading', { name: fr.admin.customAmbianceTitle })

    expect(
      screen.queryByRole('button', { name: fr.admin.appearance.previewWallWaiting }),
    ).toBeNull()
    expect(within(phoneFrame() as HTMLElement).queryByTestId('host-logo')).toBeNull()
    expect(within(phoneFrame() as HTMLElement).queryByTestId('host-greeting')).toBeNull()
  })
})

describe('CustomAmbiancePage of a suspended client', () => {
  it('offers nothing to save', async () => {
    renderPage(
      fakeApi({ getEvent: vi.fn(async () => eventWith(CUSTOM_THEME, { suspended: true })) }),
    )

    expect(await screen.findByText(fr.errors['client.suspended'])).toBeVisible()
    expect(screen.getByRole('button', { name: fr.app.save })).toBeDisabled()
  })
})
