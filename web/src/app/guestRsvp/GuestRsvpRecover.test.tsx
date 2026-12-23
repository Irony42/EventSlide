import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../lib/i18n/fr'
import { ApiError } from '../../lib/http'
import {
  forgetEditToken,
  forgetTakenRecoverToken,
  readStoredEditToken,
  readStoredHouseholdToken,
  storeEditToken,
  storeHouseholdToken,
} from '../../lib/rsvp/rsvpDevice'
import type { Api } from '../../lib/api/client'
import {
  aGuestOwnRsvp,
  aGuestRsvpPage,
  anAbout,
  fakeApi,
  renderWithProviders,
} from '../../testing/renderWithProviders'
import { GuestRsvpBlock } from './GuestRsvpBlock'

/**
 * "Vous avez déjà répondu ? Recevoir mon lien" and the recovery link (spec 45, G2): the page that offers it, the
 * answer that tells nothing, and the `#k=` fragment that opens once.
 */

const TOKEN = '7QX0M4TZ2KD9WB3H'
const t = fr.rsvp.guest
const BOX_MAILS = anAbout({ features: { ...anAbout().features, guestMail: true } })

const render = (api: Partial<Api> = {}, page = aGuestRsvpPage({ mailOffered: true })) =>
  renderWithProviders(<GuestRsvpBlock rsvp={page} token={TOKEN} locale="fr" />, {
    api: fakeApi({ about: vi.fn(async () => BOX_MAILS), ...api }),
  })

beforeEach(() => {
  window.localStorage.clear()
  forgetEditToken(TOKEN)
  forgetTakenRecoverToken(TOKEN)
})

afterEach(() => {
  vi.restoreAllMocks()
  window.history.replaceState(null, '', '/')
})

describe('"Recevoir mon lien"', () => {
  it('stays folded until it is asked for: the stylesheet does not reopen the hidden form', async () => {
    const user = userEvent.setup()
    render()

    const toggle = await screen.findByRole('button', { name: t.recoverAsk })
    const form = document.getElementById(toggle.getAttribute('aria-controls') ?? '')
    if (form === null) throw new Error('the toggle controls no form')
    // The computed style, not `toBeVisible`, which reads the attribute and would pass whatever the CSS says.
    expect(getComputedStyle(form).display).toBe('none')

    await user.click(toggle)

    expect(getComputedStyle(form).display).toBe('flex')
  })

  it('asks for the address, sends it, and says a mail leaves if the address was given: the same line for any address', async () => {
    const user = userEvent.setup()
    const guestRecoverRequest = vi.fn(async () => ({ requested: true as const }))
    render({ guestRecoverRequest })

    const toggle = await screen.findByRole('button', { name: t.recoverAsk })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await user.type(screen.getByLabelText(t.recoverLabel), '  lea@example.test ')
    await user.click(screen.getByRole('button', { name: t.recoverSend }))

    expect(await screen.findByText(t.recoverDone)).toBeInTheDocument()
    expect(guestRecoverRequest).toHaveBeenCalledWith(TOKEN, { email: 'lea@example.test' })
    expect(screen.getByRole('status', { name: '' })).toBeInTheDocument()
  })

  it('sends the honeypot when something fills it, and nothing for an empty address', async () => {
    const user = userEvent.setup()
    const guestRecoverRequest = vi.fn(async () => ({ requested: true as const }))
    const { container } = render({ guestRecoverRequest })
    await user.click(await screen.findByRole('button', { name: t.recoverAsk }))

    await user.click(screen.getByRole('button', { name: t.recoverSend }))
    expect(guestRecoverRequest).not.toHaveBeenCalled()

    await user.type(screen.getByLabelText(t.recoverLabel), 'lea@example.test')
    const trap = container.querySelector<HTMLInputElement>('form input[name="website"]')
    await user.type(trap!, 'spam')
    await user.click(screen.getByRole('button', { name: t.recoverSend }))

    await waitFor(() =>
      expect(guestRecoverRequest).toHaveBeenCalledWith(TOKEN, {
        email: 'lea@example.test',
        website: 'spam',
      }),
    )
  })

  it('says it is busy on a 429, and that it failed on any other refusal', async () => {
    const user = userEvent.setup()
    const guestRecoverRequest = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(429, 'rate.limited'))
      .mockRejectedValueOnce(new ApiError(0, 'network'))
    render({ guestRecoverRequest })
    await user.click(await screen.findByRole('button', { name: t.recoverAsk }))
    await user.type(screen.getByLabelText(t.recoverLabel), 'lea@example.test')

    await user.click(screen.getByRole('button', { name: t.recoverSend }))
    expect(await screen.findByText(t.recoverBusy)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: t.recoverSend }))
    expect(await screen.findByText(t.recoverFailed)).toBeInTheDocument()
  })

  it('is not offered when the box sends no mail to guests, or the invitation does not', async () => {
    render({ about: vi.fn(async () => anAbout()) })
    await screen.findByRole('button', { name: t.yes })
    expect(screen.queryByRole('button', { name: t.recoverAsk })).not.toBeInTheDocument()
  })

  it('is not offered when this device already holds a reply', async () => {
    storeEditToken(TOKEN, 'held-token-123')
    render({ guestRsvp: vi.fn(async () => ({ rsvp: aGuestOwnRsvp(), mail: null })) })

    await screen.findByRole('button', { name: t.delete })
    expect(screen.queryByRole('button', { name: t.recoverAsk })).not.toBeInTheDocument()
  })
})

describe('a recovery link (#k=)', () => {
  it('opens once: the new token is kept, the fragment is gone, and the reply is read with it', async () => {
    window.history.replaceState(null, '', `/i/${TOKEN}#k=ABCDEFGH12345678`)
    const guestRecoverConfirm = vi.fn(async () => ({ editToken: 'brand-new-token-1' }))
    const guestRsvp = vi.fn(async () => ({
      rsvp: aGuestOwnRsvp({ name: 'Léa Martin' }),
      mail: null,
    }))
    render({ guestRecoverConfirm, guestRsvp })

    await screen.findByRole('button', { name: t.delete })

    expect(guestRecoverConfirm).toHaveBeenCalledTimes(1)
    expect(guestRecoverConfirm).toHaveBeenCalledWith(TOKEN, 'ABCDEFGH12345678')
    expect(guestRsvp).toHaveBeenCalledWith(TOKEN, 'brand-new-token-1', expect.anything())
    expect(readStoredEditToken(TOKEN)).toBe('brand-new-token-1')
    expect(window.location.hash).toBe('')
  })

  it('says the link no longer works when it is refused, and keeps what the device held', async () => {
    window.history.replaceState(null, '', `/i/${TOKEN}#k=ABCDEFGH12345678`)
    const guestRecoverConfirm = vi.fn(async () => {
      throw new ApiError(404, 'rsvp.recoverExpired')
    })
    render({ guestRecoverConfirm })

    expect(await screen.findByText(t.recoverExpired)).toBeInTheDocument()
    expect(readStoredEditToken(TOKEN)).toBeNull()
    expect(screen.getByRole('button', { name: t.recoverAsk })).toBeInTheDocument()
  })

  it('keeps the reply the device held when the link is refused', async () => {
    storeEditToken(TOKEN, 'held-token-123')
    window.history.replaceState(null, '', `/i/${TOKEN}#k=ABCDEFGH12345678`)
    const guestRecoverConfirm = vi.fn(async () => {
      throw new ApiError(404, 'rsvp.recoverExpired')
    })
    const guestRsvp = vi.fn(async () => ({ rsvp: aGuestOwnRsvp(), mail: null }))
    render({ guestRecoverConfirm, guestRsvp })

    await screen.findByRole('button', { name: t.delete })
    expect(guestRsvp).toHaveBeenCalledWith(TOKEN, 'held-token-123', expect.anything())
    expect(readStoredEditToken(TOKEN)).toBe('held-token-123')
  })

  it('spends the link once even when the page runs its effects twice (StrictMode)', async () => {
    window.history.replaceState(null, '', `/i/${TOKEN}#k=ABCDEFGH12345678`)
    const guestRecoverConfirm = vi.fn(async () => ({ editToken: 'brand-new-token-1' }))
    renderWithProviders(
      <StrictMode>
        <GuestRsvpBlock rsvp={aGuestRsvpPage({ mailOffered: true })} token={TOKEN} locale="fr" />
      </StrictMode>,
      { api: fakeApi({ about: vi.fn(async () => BOX_MAILS), guestRecoverConfirm }) },
    )

    await screen.findByRole('button', { name: t.delete })

    expect(guestRecoverConfirm).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(t.recoverExpired)).not.toBeInTheDocument()
  })

  it('opens a link pasted into a tab that is already open', async () => {
    const guestRecoverConfirm = vi.fn(async () => ({ editToken: 'pasted-new-token-1' }))
    const guestRsvp = vi.fn(async () => ({
      rsvp: aGuestOwnRsvp({ name: 'Tom Martin' }),
      mail: null,
    }))
    render({ guestRecoverConfirm, guestRsvp })
    await screen.findByRole('button', { name: t.recoverAsk })

    window.history.replaceState(null, '', `/i/${TOKEN}#k=ZYXWVUTS87654321`)
    window.dispatchEvent(new HashChangeEvent('hashchange'))

    await screen.findByRole('button', { name: t.delete })
    expect(guestRecoverConfirm).toHaveBeenCalledWith(TOKEN, 'ZYXWVUTS87654321')
  })
})

describe('a recovery link that fails or succeeds (spec 45)', () => {
  const link = () => window.history.replaceState(null, '', `/i/${TOKEN}#k=ABCDEFGH12345678`)

  it('says the connection failed, not that the link expired, and a retry spends the same link', async () => {
    const user = userEvent.setup()
    link()
    const guestRecoverConfirm = vi
      .fn<Api['guestRecoverConfirm']>()
      .mockRejectedValueOnce(new ApiError(0, 'network'))
      .mockResolvedValueOnce({ editToken: 'brand-new-token-1' })
    const guestRsvp = vi.fn(async () => ({ rsvp: aGuestOwnRsvp(), mail: null }))
    render({ guestRecoverConfirm, guestRsvp })

    expect(await screen.findByText(t.recoverOpenFailed)).toBeInTheDocument()
    expect(screen.queryByText(t.recoverExpired)).not.toBeInTheDocument()
    expect(window.location.hash).toBe('')

    await user.click(screen.getByRole('button', { name: t.recoverRetry }))

    await screen.findByRole('button', { name: t.delete })
    expect(guestRecoverConfirm).toHaveBeenCalledTimes(2)
    expect(guestRecoverConfirm).toHaveBeenLastCalledWith(TOKEN, 'ABCDEFGH12345678')
    expect(readStoredEditToken(TOKEN)).toBe('brand-new-token-1')
    expect(screen.queryByText(t.recoverOpenFailed)).not.toBeInTheDocument()
  })

  it('treats a server error as a failure to retry, and only a 404 as a dead link', async () => {
    link()
    render({ guestRecoverConfirm: vi.fn(async () => Promise.reject(new ApiError(503, 'server'))) })

    expect(await screen.findByText(t.recoverOpenFailed)).toBeInTheDocument()
    expect(screen.queryByText(t.recoverExpired)).not.toBeInTheDocument()
  })

  it('also offers the retry on a closed invitation', async () => {
    link()
    render(
      { guestRecoverConfirm: vi.fn(async () => Promise.reject(new ApiError(0, 'network'))) },
      aGuestRsvpPage({ state: 'closed', mailOffered: true }),
    )

    expect(await screen.findByText(t.recoverOpenFailed)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: t.recoverRetry })).toBeInTheDocument()
  })

  it('keeps the household link of the device until the recovery link opened', async () => {
    storeHouseholdToken(TOKEN, 'HOUSEHOLD-LINK-1')
    link()
    render({ guestRecoverConfirm: vi.fn(async () => Promise.reject(new ApiError(0, 'network'))) })
    await screen.findByText(t.recoverOpenFailed)
    expect(readStoredHouseholdToken(TOKEN)).toBe('HOUSEHOLD-LINK-1')
  })

  it('keeps the household link when the link is refused', async () => {
    storeHouseholdToken(TOKEN, 'HOUSEHOLD-LINK-1')
    link()
    render({
      guestRecoverConfirm: vi.fn(async () =>
        Promise.reject(new ApiError(404, 'rsvp.recoverExpired')),
      ),
    })
    await screen.findByText(t.recoverExpired)
    expect(readStoredHouseholdToken(TOKEN)).toBe('HOUSEHOLD-LINK-1')
  })

  it('forgets the household link once the recovery link opened', async () => {
    storeHouseholdToken(TOKEN, 'HOUSEHOLD-LINK-1')
    link()
    render({
      guestRecoverConfirm: vi.fn(async () => ({ editToken: 'brand-new-token-1' })),
      guestRsvp: vi.fn(async () => ({ rsvp: aGuestOwnRsvp(), mail: null })),
    })

    await screen.findByRole('button', { name: t.delete })

    expect(readStoredHouseholdToken(TOKEN)).toBeNull()
  })
})

describe('"Recevoir mon lien", for keyboard and screen readers (spec 45)', () => {
  it('has its status region in the page before the form is opened, outside the form', async () => {
    const { container } = render()
    await screen.findByRole('button', { name: t.recoverAsk })

    const status = screen.getByRole('status')

    expect(status).toBeInTheDocument()
    expect(container.querySelector('form')?.contains(status)).toBe(false)
  })

  it('says an empty address is wrong instead of returning silently: aria-invalid, a message, focus on the field', async () => {
    const user = userEvent.setup()
    const guestRecoverRequest = vi.fn(async () => ({ requested: true as const }))
    render({ guestRecoverRequest })
    await user.click(await screen.findByRole('button', { name: t.recoverAsk }))
    const field = screen.getByLabelText(t.recoverLabel)

    await user.click(screen.getByRole('button', { name: t.recoverSend }))

    expect(guestRecoverRequest).not.toHaveBeenCalled()
    expect(field).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('status')).toHaveTextContent(t.recoverEmpty)
    expect(field).toHaveAttribute('aria-describedby', screen.getByRole('status').id)
    expect(field).toHaveFocus()

    await user.type(field, 'lea@example.test')
    await user.click(screen.getByRole('button', { name: t.recoverSend }))
    await screen.findByText(t.recoverDone)
    expect(field).not.toHaveAttribute('aria-invalid')
  })

  it('moves focus to the status once the answer is in, and empties it while the next ask is out', async () => {
    const user = userEvent.setup()
    const release: { current: (() => void) | null } = { current: null }
    const guestRecoverRequest = vi
      .fn<Api['guestRecoverRequest']>()
      .mockResolvedValueOnce({ requested: true })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release.current = () => resolve({ requested: true })
          }),
      )
    render({ guestRecoverRequest })
    await user.click(await screen.findByRole('button', { name: t.recoverAsk }))
    await user.type(screen.getByLabelText(t.recoverLabel), 'lea@example.test')

    await user.click(screen.getByRole('button', { name: t.recoverSend }))
    await screen.findByText(t.recoverDone)
    expect(screen.getByRole('status')).toHaveFocus()

    await user.click(screen.getByRole('button', { name: t.recoverSend }))
    await waitFor(() => expect(guestRecoverRequest).toHaveBeenCalledTimes(2))
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
    release.current?.()
    await screen.findByText(t.recoverDone)
  })
})
