import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Api } from '../../../lib/api/client'
import type { EventDto } from '../../../lib/api/dto'
import { formatDay } from '../../../lib/format'
import { ApiError } from '../../../lib/http'
import { en } from '../../../lib/i18n/en'
import { fr } from '../../../lib/i18n/fr'
import {
  aShareLink,
  anEventDto,
  fakeApi,
  renderWithProviders,
} from '../../../testing/renderWithProviders'
import { AlbumCard } from './AlbumCard'
import { neverKey, laterKey } from './useAlbumCardDismissal'

const URL_SHOWN = 'https://photos.example.test/g/le-jeton-du-lien'
const FINISHED: Partial<EventDto> = {
  status: 'closed',
  publishedCount: 3,
  photoCount: 3,
  name: 'Camille & Sacha',
}

const render = (api: Api, event: Partial<EventDto> = FINISHED, options = {}) =>
  renderWithProviders(<AlbumCard event={anEventDto(event)} />, { api, ...options })

const clipboard = (value: unknown) =>
  Object.defineProperty(navigator, 'clipboard', { value, configurable: true })
const setShare = (share: ((data: ShareData) => Promise<void>) | undefined) =>
  Object.defineProperty(navigator, 'share', { value: share, configurable: true, writable: true })
const leave = () => {
  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  return event.defaultPrevented
}
const create = async () =>
  userEvent.click(await screen.findByRole('button', { name: fr.albumCard.create }))

beforeEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
  clipboard({ writeText: vi.fn(async () => undefined) })
})
afterEach(() => {
  Reflect.deleteProperty(navigator, 'share')
})

import { buildAlbumHtml } from '../siteSnippet/siteSnippet'

describe('AlbumCard', () => {
  it('creates the link with the default lifetime and no password (POST body is empty)', async () => {
    const api = fakeApi()
    render(api)

    await create()

    expect(api.createShareLink).toHaveBeenCalledWith('camille-et-sacha', {})
    expect(await screen.findByText(fr.albumCard.created)).toBeVisible()
  })

  describe('the mail to the guests (spec 45, G7)', () => {
    const link = aShareLink()
    const withAudience = (audience: number, extra: Partial<Api> = {}) =>
      fakeApi({
        shareLink: vi.fn(async () => ({ link: null, guestMail: { audience, round: null } })),
        ...extra,
      })

    it('offers the choice with the number of guests, and sends no mail unless it is ticked', async () => {
      const api = withAudience(12)
      render(api)
      expect(
        await screen.findByRole('checkbox', { name: fr.albumCard.mailTick(12) }),
      ).not.toBeChecked()

      await create()

      expect(api.createShareLink).toHaveBeenCalledWith('camille-et-sacha', {})
    })

    it('asks for the mail when the box is ticked, and says how it goes', async () => {
      const api = withAudience(2, {
        createShareLink: vi.fn(async () => ({
          link,
          url: URL_SHOWN,
          guestMail: { sending: 2, degraded: false },
        })),
      })
      render(api)

      await userEvent.click(await screen.findByRole('checkbox', { name: fr.albumCard.mailTick(2) }))
      await create()

      expect(api.createShareLink).toHaveBeenCalledWith('camille-et-sacha', { mailGuests: true })
      expect(await screen.findByTestId('album-mail-status')).toHaveTextContent(
        'Envoi du lien à 2 invités…',
      )
    })

    it('shows how many were sent once the server has counted them, as long as it takes', async () => {
      const albumMailRound = vi
        .fn()
        .mockResolvedValueOnce({ round: { planned: 2, sent: 0, unsent: 0, done: false } })
        .mockResolvedValue({ round: { planned: 2, sent: 1, unsent: 1, done: true } })
      const api = fakeApi({
        shareLink: vi.fn(async () => ({ link: null, guestMail: { audience: 2, round: null } })),
        albumMailRound,
        createShareLink: vi.fn(async () => ({
          link,
          url: URL_SHOWN,
          guestMail: { sending: 2, degraded: false },
        })),
      })
      render(api)
      await userEvent.click(await screen.findByRole('checkbox', { name: fr.albumCard.mailTick(2) }))
      await create()
      await screen.findByTestId('album-mail-status')

      expect(
        await screen.findByText(/1 envoyé, 1 n’a pas pu partir/, undefined, { timeout: 6000 }),
      ).toBeVisible()
      expect(api.albumMailRound).toHaveBeenCalledWith('camille-et-sacha', expect.anything())
    })

    it('says neutrally that the mails could not be set up when the server says so', async () => {
      const api = withAudience(2, {
        createShareLink: vi.fn(async () => ({
          link,
          url: URL_SHOWN,
          guestMail: { sending: 0, degraded: true },
        })),
      })
      render(api)
      await userEvent.click(await screen.findByRole('checkbox', { name: fr.albumCard.mailTick(2) }))
      await create()

      expect(await screen.findByTestId('album-mail-degraded')).toBeVisible()
      expect(screen.queryByTestId('album-mail-status')).toBeNull()
    })

    it('says nothing of the guests when the host did not ask for the mail', async () => {
      render(withAudience(5))
      await create()

      expect(await screen.findByText(fr.albumCard.created)).toBeVisible()
      expect(screen.queryByTestId('album-mail-status')).toBeNull()
    })

    it('offers nothing when no guest left an address', async () => {
      render(withAudience(0))
      await screen.findByRole('button', { name: fr.albumCard.create })

      expect(screen.queryByRole('checkbox')).toBeNull()
    })
  })

  it('shows the message in the host’s language with the event name, the address and the expiry', async () => {
    const link = aShareLink({ expiresAt: '2026-07-20T10:04:11.031Z' })
    const api = fakeApi({ createShareLink: vi.fn(async () => ({ link, url: URL_SHOWN })) })
    render(api)

    await create()

    const message = await screen.findByLabelText<HTMLTextAreaElement>(fr.albumCard.messageLabel)
    expect(message.value).toBe(
      fr.albumCard.message('Camille & Sacha', URL_SHOWN, formatDay(link.expiresAt, 'fr') ?? ''),
    )
    expect(message.value).toContain('Camille & Sacha')
    expect(message.value).toContain(URL_SHOWN)
    expect(message.value).toContain(formatDay(link.expiresAt, 'fr'))
    expect(message.value).toContain('jusqu’au 20 juillet 2026.')
    expect(message.value).not.toMatch(/\d{2}:\d{2}/)
    expect(screen.getByLabelText(fr.admin.shareLinkUrl)).toHaveValue(URL_SHOWN)
  })

  it('writes the message in the console’s language, not the wall’s', async () => {
    render(
      fakeApi(),
      { ...FINISHED, settings: { ...anEventDto().settings, wallLanguage: 'fr' } },
      {
        locale: 'en',
      },
    )

    await userEvent.click(await screen.findByRole('button', { name: en.albumCard.create }))

    const message = await screen.findByLabelText<HTMLTextAreaElement>(en.albumCard.messageLabel)
    expect(message.value).toContain('Thank you for making')
  })

  it('lets the host edit the message and copies the edited text', async () => {
    const writeText = vi.fn(async () => undefined)
    clipboard({ writeText })
    render(fakeApi())
    await create()

    const message = await screen.findByLabelText(fr.albumCard.messageLabel)
    await userEvent.clear(message)
    await userEvent.type(message, 'Bonjour à tous')
    await userEvent.click(screen.getByRole('button', { name: fr.albumCard.copyMessage }))

    expect(writeText).toHaveBeenCalledWith('Bonjour à tous')
    expect(await screen.findByText(fr.albumCard.copied)).toBeVisible()
  })

  it('copies the bare address from the small button', async () => {
    const writeText = vi.fn(async () => undefined)
    clipboard({ writeText })
    render(fakeApi())
    await create()

    await userEvent.click(await screen.findByRole('button', { name: fr.admin.shareLinkCopy }))

    expect(writeText).toHaveBeenCalledWith(URL_SHOWN)
  })

  it('says so, in words, when the browser refuses the copy and selects the text', async () => {
    clipboard({ writeText: vi.fn(async () => Promise.reject(new Error('denied'))) })
    render(fakeApi())
    await create()

    await userEvent.click(await screen.findByRole('button', { name: fr.albumCard.copyMessage }))

    expect(await screen.findByRole('alert')).toHaveTextContent(fr.albumCard.copyFailed)
    const field = screen.getByLabelText<HTMLTextAreaElement>(fr.albumCard.messageLabel)
    expect(field).toHaveFocus()
    expect(field.selectionStart).toBe(0)
    expect(field.selectionEnd).toBe(field.value.length)
  })

  describe('the share sheet', () => {
    it('offers Partager only where navigator.share exists, and passes the message', async () => {
      render(fakeApi())
      await create()
      await screen.findByText(fr.albumCard.created)
      expect(screen.queryByRole('button', { name: fr.albumCard.share })).toBeNull()
    })

    it('passes the message as text when there is a share sheet', async () => {
      const share = vi.fn(async () => undefined)
      setShare(share)
      render(fakeApi())
      await create()

      await userEvent.click(await screen.findByRole('button', { name: fr.albumCard.share }))

      const field = screen.getByLabelText<HTMLTextAreaElement>(fr.albumCard.messageLabel)
      expect(share).toHaveBeenCalledWith({ text: field.value })
      await waitFor(() => expect(leave()).toBe(false))
    })

    it('treats a closed share sheet as nothing', async () => {
      setShare(vi.fn(async () => Promise.reject(new DOMException('closed', 'AbortError'))))
      const writeText = vi.fn(async () => undefined)
      clipboard({ writeText })
      render(fakeApi())
      await create()

      await userEvent.click(await screen.findByRole('button', { name: fr.albumCard.share }))

      expect(writeText).not.toHaveBeenCalled()
      expect(screen.queryByRole('alert')).toBeNull()
      // Nothing left the page: the question on leaving stays.
      expect(leave()).toBe(true)
    })

    it('falls back to copying when the share sheet fails for another reason', async () => {
      setShare(vi.fn(async () => Promise.reject(new DOMException('no', 'NotAllowedError'))))
      const writeText = vi.fn(async () => undefined)
      clipboard({ writeText })
      render(fakeApi())
      await create()

      await userEvent.click(await screen.findByRole('button', { name: fr.albumCard.share }))

      await waitFor(() => expect(writeText).toHaveBeenCalled())
    })
  })

  it('warns before leaving while the address was neither copied nor shared', async () => {
    render(fakeApi())
    expect(leave()).toBe(false)

    await create()
    await screen.findByText(fr.albumCard.created)
    expect(leave()).toBe(true)

    await userEvent.click(screen.getByRole('button', { name: fr.albumCard.copyMessage }))
    await waitFor(() => expect(leave()).toBe(false))
  })

  it('counts a copy made by hand as the address leaving the page', async () => {
    render(fakeApi())
    await create()

    fireEvent.copy(await screen.findByLabelText(fr.albumCard.messageLabel))

    await waitFor(() => expect(leave()).toBe(false))
  })

  it('disappears when a link is available, and without asking again', async () => {
    const api = fakeApi({ shareLink: vi.fn(async () => ({ link: aShareLink() })) })
    render(api)

    await waitFor(() => expect(api.shareLink).toHaveBeenCalled())
    expect(screen.queryByRole('button', { name: fr.albumCard.create })).toBeNull()
  })

  it('is back when the link has run out', async () => {
    const api = fakeApi({
      shareLink: vi.fn(async () => ({ link: aShareLink({ available: false }) })),
    })
    render(api)

    expect(await screen.findByRole('button', { name: fr.albumCard.create })).toBeVisible()
  })

  it('shows the server’s message when creation fails', async () => {
    const api = fakeApi({
      createShareLink: vi.fn(async () => {
        throw new ApiError(403, 'auth.forbidden')
      }),
    })
    render(api)

    await create()

    expect(await screen.findByRole('alert')).toBeVisible()
    expect(screen.getByRole('button', { name: fr.albumCard.create })).toBeVisible()
  })

  describe('who is asked, and when', () => {
    it('does not call GET share-link for a moderator or a live event', async () => {
      const api = fakeApi()
      render(api, { ...FINISHED, role: 'moderator' })
      render(api, { ...FINISHED, status: 'live' })

      await new Promise((resolve) => setTimeout(resolve, 20))

      expect(api.shareLink).not.toHaveBeenCalled()
      expect(screen.queryByRole('button', { name: fr.albumCard.create })).toBeNull()
    })

    it('does not call it while no photograph is published, nor while the reveal is held back', async () => {
      const api = fakeApi()
      render(api, { ...FINISHED, publishedCount: 0, photoCount: 4, pendingCount: 4 })
      render(api, {
        ...FINISHED,
        reveal: {
          enabled: true,
          revealed: false,
          atMs: null,
          serverNowMs: 0,
          film: true,
          readyCount: 3,
        },
      })

      await new Promise((resolve) => setTimeout(resolve, 20))

      expect(api.shareLink).not.toHaveBeenCalled()
    })
  })

  describe('Plus tard and Non merci', () => {
    it('hides for good after Non merci, on this device, for this event only', async () => {
      const api = fakeApi()
      const first = render(api)

      await userEvent.click(await screen.findByRole('button', { name: fr.albumCard.never }))

      expect(screen.queryByRole('button', { name: fr.albumCard.create })).toBeNull()
      expect(window.localStorage.getItem(neverKey('event-1'))).toBe('1')
      first.unmount()
      api.shareLink = vi.fn(async () => ({ link: null }))
      render(api)
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(screen.queryByRole('button', { name: fr.albumCard.create })).toBeNull()
      expect(api.shareLink).not.toHaveBeenCalled()
    })

    it('hides for this tab session after Plus tard', async () => {
      render(fakeApi())

      await userEvent.click(await screen.findByRole('button', { name: fr.albumCard.later }))

      expect(screen.queryByRole('button', { name: fr.albumCard.create })).toBeNull()
      expect(window.sessionStorage.getItem(laterKey('event-1'))).toBe('1')
      expect(window.localStorage.getItem(laterKey('event-1'))).toBeNull()
    })
  })

  it('never writes the address to a storage', async () => {
    render(fakeApi())
    await create()
    await screen.findByText(fr.albumCard.created)

    const kept = JSON.stringify({ ...window.localStorage, ...window.sessionStorage })
    expect(kept).not.toContain('le-jeton-du-lien')
  })

  describe('the HTML for a website (spec 51)', () => {
    it('has no HTML tab before the link exists', async () => {
      render(fakeApi())
      await screen.findByRole('button', { name: fr.albumCard.create })

      expect(screen.queryByRole('tab', { name: fr.albumCard.tabHtml })).toBeNull()
    })

    it('says the same thing as the message, paragraph by paragraph, with the address as a link', async () => {
      const link = aShareLink({ expiresAt: '2026-07-20T10:04:11.031Z' })
      render(fakeApi({ createShareLink: vi.fn(async () => ({ link, url: URL_SHOWN })) }))
      await create()
      const message = fr.albumCard.message(
        'Camille & Sacha',
        URL_SHOWN,
        formatDay(link.expiresAt, 'fr') ?? '',
      )

      await userEvent.click(await screen.findByRole('tab', { name: fr.albumCard.tabHtml }))

      const html = screen.getByLabelText<HTMLTextAreaElement>(fr.albumCard.htmlLabel)
      expect(html).toHaveAttribute('readonly')
      expect(html.value).toBe(buildAlbumHtml(message, URL_SHOWN))
      expect(html.value).toContain('Camille &amp; Sacha')
      expect(html.value).toContain(`<a href="${URL_SHOWN}">${URL_SHOWN}</a>`)
      // Shown as text: nothing in the tab is a live link.
      expect(screen.queryByRole('link', { name: URL_SHOWN })).toBeNull()
    })

    it('copies the HTML and counts it as the address having left the page', async () => {
      const writeText = vi.fn(async () => undefined)
      clipboard({ writeText })
      render(fakeApi())
      await create()
      expect(leave()).toBe(true)

      await userEvent.click(await screen.findByRole('tab', { name: fr.albumCard.tabHtml }))
      await userEvent.click(screen.getByRole('button', { name: fr.albumCard.copyHtml }))

      expect(writeText).toHaveBeenCalledWith(expect.stringContaining('<p>'))
      expect(await screen.findByText(fr.albumCard.htmlCopied)).toBeVisible()
      expect(leave()).toBe(false)
    })

    it('follows the host’s edits to the message', async () => {
      render(fakeApi())
      await create()
      const message = await screen.findByLabelText(fr.albumCard.messageLabel)
      await userEvent.clear(message)
      await userEvent.type(message, 'Bonjour à tous')

      await userEvent.click(screen.getByRole('tab', { name: fr.albumCard.tabHtml }))

      expect(screen.getByLabelText<HTMLTextAreaElement>(fr.albumCard.htmlLabel).value).toBe(
        buildAlbumHtml('Bonjour à tous', URL_SHOWN),
      )
    })
  })
})
