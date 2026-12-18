import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../lib/i18n/fr'
import { forgetEditToken, storeEditToken } from '../../lib/rsvp/rsvpDevice'
import type { Api } from '../../lib/api/client'
import type { GuestRsvpCreateInput, GuestRsvpInput } from '../../lib/api/client/invite'
import {
  aGuestOwnRsvp,
  aGuestRsvpPage,
  anAbout,
  fakeApi,
  renderWithProviders,
} from '../../testing/renderWithProviders'
import { GuestRsvpBlock } from './GuestRsvpBlock'

/**
 * The address a guest may give with a reply (spec 45): offered only when the box sends mail to guests **and**
 * the invitation allows it, sent with the reply, shown back masked, changed or let go on the guest's own reply.
 */

const TOKEN = '7QX0M4TZ2KD9WB3H'
const t = fr.rsvp.guest

const BOX_MAILS = anAbout({
  features: { ...anAbout().features, guestMail: true },
})

const render = (api: Partial<Api> = {}, page = aGuestRsvpPage({ mailOffered: true })) =>
  renderWithProviders(<GuestRsvpBlock rsvp={page} token={TOKEN} locale="fr" />, {
    api: fakeApi({ about: vi.fn(async () => BOX_MAILS), ...api }),
  })

beforeEach(() => {
  window.localStorage.clear()
  forgetEditToken(TOKEN)
})

afterEach(() => {
  vi.restoreAllMocks()
})

const answerYes = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: t.yes }))
  await user.type(screen.getByLabelText(new RegExp(t.nameLabel)), 'Léa Martin')
}

describe('the address on a new reply', () => {
  it('offers a box that opens the address field, with what happens to the address', async () => {
    const user = userEvent.setup()
    render()
    await answerYes(user)

    const box = await screen.findByRole('checkbox', { name: t.mailLabel })
    expect(screen.queryByLabelText(t.mailAddressLabel)).not.toBeInTheDocument()

    await user.click(box)

    expect(screen.getByLabelText(t.mailAddressLabel)).toBeInTheDocument()
    expect(screen.getByText(t.mailHint)).toBeInTheDocument()
  })

  it('offers nothing when the box sends no mail to guests, even if the invitation allows it', async () => {
    const user = userEvent.setup()
    render({ about: vi.fn(async () => anAbout()) })
    await answerYes(user)

    expect(screen.queryByRole('checkbox', { name: t.mailLabel })).not.toBeInTheDocument()
  })

  it('offers nothing when the host switched the mails off on this invitation', async () => {
    const user = userEvent.setup()
    render({}, aGuestRsvpPage({ mailOffered: false }))
    await answerYes(user)

    await waitFor(() =>
      expect(screen.queryByRole('checkbox', { name: t.mailLabel })).not.toBeInTheDocument(),
    )
  })

  it('sends the address with the reply when the box is ticked, and says where the mail goes (masked)', async () => {
    const user = userEvent.setup()
    const guestRsvpCreate = vi.fn(async (_token: string, _input: GuestRsvpCreateInput) => ({
      rsvp: aGuestOwnRsvp({ name: 'Léa Martin' }),
      editToken: 'token-from-the-box',
      mail: { masked: 'l***@example.test' },
      receipt: 'sending' as const,
    }))
    render({ guestRsvpCreate })
    await answerYes(user)

    await user.click(await screen.findByRole('checkbox', { name: t.mailLabel }))
    await user.type(screen.getByLabelText(t.mailAddressLabel), '  lea@example.test ')
    await user.click(screen.getByRole('button', { name: t.send }))

    await screen.findByText(t.mailSent('l***@example.test'))
    expect(guestRsvpCreate).toHaveBeenCalledWith(
      TOKEN,
      expect.objectContaining({ email: 'lea@example.test' }),
    )
    expect(screen.queryByText(/lea@example\.test/)).not.toBeInTheDocument()
  })

  it('sends no address when the box is left alone', async () => {
    const user = userEvent.setup()
    const guestRsvpCreate = vi.fn(async (_token: string, _input: GuestRsvpCreateInput) => ({
      rsvp: aGuestOwnRsvp(),
      editToken: 'x',
      mail: null,
      receipt: 'none' as const,
    }))
    render({ guestRsvpCreate })
    await answerYes(user)
    await screen.findByRole('checkbox', { name: t.mailLabel })

    await user.click(screen.getByRole('button', { name: t.send }))

    await waitFor(() => expect(guestRsvpCreate).toHaveBeenCalled())
    expect(guestRsvpCreate.mock.calls[0]?.[1]).not.toHaveProperty('email')
  })

  it('says why an address was refused, in the guest’s words', async () => {
    const user = userEvent.setup()
    const { ApiError } = await import('../../lib/http')
    const guestRsvpCreate = vi.fn(async () => {
      throw new ApiError(400, 'rsvp.emailInvalid', {})
    })
    render({ guestRsvpCreate })
    await answerYes(user)
    await user.click(await screen.findByRole('checkbox', { name: t.mailLabel }))
    await user.type(screen.getByLabelText(t.mailAddressLabel), 'nope')
    await user.click(screen.getByRole('button', { name: t.send }))

    const input = screen.getByLabelText(t.mailAddressLabel)
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(fr.errors['rsvp.emailInvalid'] as string),
    )
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveFocus()
    expect(input.getAttribute('aria-describedby')).toContain(screen.getByRole('alert').id)
  })

  it('describes the field by its hint and keeps the live region empty until something is wrong', async () => {
    const user = userEvent.setup()
    render()
    await answerYes(user)
    await user.click(await screen.findByRole('checkbox', { name: t.mailLabel }))

    const input = screen.getByLabelText(t.mailAddressLabel)
    const hint = screen.getByText(t.mailHint)
    expect(input.getAttribute('aria-describedby')).toContain(hint.id)
    expect(input).not.toHaveAttribute('aria-invalid')
    expect(screen.getByRole('alert')).toBeEmptyDOMElement()
  })

  it('hides the field when the server says the mails are off, keeps the draft, and sends again without an address', async () => {
    const user = userEvent.setup()
    const { ApiError } = await import('../../lib/http')
    const guestRsvpCreate = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(409, 'rsvp.emailOff', {}))
      .mockResolvedValueOnce({
        rsvp: aGuestOwnRsvp({ name: 'Léa Martin' }),
        editToken: 'x',
        mail: null,
        receipt: 'none' as const,
      })
    render({ guestRsvpCreate })
    await answerYes(user)
    await user.click(await screen.findByRole('checkbox', { name: t.mailLabel }))
    await user.type(screen.getByLabelText(t.mailAddressLabel), 'lea@example.test')
    await user.click(screen.getByRole('button', { name: t.send }))

    await waitFor(() =>
      expect(screen.queryByRole('checkbox', { name: t.mailLabel })).not.toBeInTheDocument(),
    )
    expect(screen.getByText(fr.errors['rsvp.emailOff'] as string)).toBeInTheDocument()
    expect(screen.getByLabelText(new RegExp(t.nameLabel))).toHaveValue('Léa Martin')

    await user.click(screen.getByRole('button', { name: t.send }))

    await waitFor(() => expect(guestRsvpCreate).toHaveBeenCalledTimes(2))
    expect(guestRsvpCreate.mock.calls[1]?.[1]).not.toHaveProperty('email')
  })
})

describe('the address on the guest’s own reply', () => {
  const own = (mail: string | null) => ({
    guestRsvp: vi.fn(async () => ({
      rsvp: aGuestOwnRsvp({ name: 'Léa Martin' }),
      mail: mail === null ? null : { masked: mail },
    })),
  })

  beforeEach(() => {
    storeEditToken(TOKEN, 'token-from-the-box')
  })

  it('shows where the mails go, masked, with the reply', async () => {
    render(own('l***@example.test'))

    expect(await screen.findByText(t.mailHeld('l***@example.test'))).toBeInTheDocument()
  })

  it('changes the address: the new one rides with the change, and nothing else says the old one', async () => {
    const user = userEvent.setup()
    const guestRsvpUpdate = vi.fn(
      async (_token: string, _edit: string, _input: GuestRsvpInput) => ({
        rsvp: aGuestOwnRsvp({ name: 'Léa Martin' }),
        mail: { masked: 'a***@example.test' },
      }),
    )
    render({ ...own('l***@example.test'), guestRsvpUpdate })
    await user.click(await screen.findByRole('button', { name: t.edit }))

    await user.type(screen.getByLabelText(new RegExp(t.mailChangeLabel)), 'autre@example.test')
    await user.click(screen.getByRole('button', { name: t.save }))

    await screen.findByText(t.mailSent('a***@example.test'))
    expect(guestRsvpUpdate).toHaveBeenCalledWith(
      TOKEN,
      'token-from-the-box',
      expect.objectContaining({ email: 'autre@example.test' }),
    )
  })

  it('stops the mails: the change carries `null`, and the page says no mail goes any more', async () => {
    const user = userEvent.setup()
    const guestRsvpUpdate = vi.fn(
      async (_token: string, _edit: string, _input: GuestRsvpInput) => ({
        rsvp: aGuestOwnRsvp({ name: 'Léa Martin' }),
        mail: null,
      }),
    )
    render({ ...own('l***@example.test'), guestRsvpUpdate })
    await user.click(await screen.findByRole('button', { name: t.edit }))

    await user.click(screen.getByRole('checkbox', { name: t.mailStopLabel }))
    await user.click(screen.getByRole('button', { name: t.save }))

    await waitFor(() => expect(guestRsvpUpdate).toHaveBeenCalled())
    expect(guestRsvpUpdate.mock.calls[0]?.[2]).toHaveProperty('email', null)
    await waitFor(() =>
      expect(screen.queryByText(t.mailHeld('l***@example.test'))).not.toBeInTheDocument(),
    )
  })

  it('still lets the guest stop the mails when the invitation no longer offers any', async () => {
    const user = userEvent.setup()
    const guestRsvpUpdate = vi.fn(
      async (_token: string, _edit: string, _input: GuestRsvpInput) => ({
        rsvp: aGuestOwnRsvp({ name: 'Léa Martin' }),
        mail: null,
      }),
    )
    render({ ...own('l***@example.test'), guestRsvpUpdate }, aGuestRsvpPage({ mailOffered: false }))
    await user.click(await screen.findByRole('button', { name: t.edit }))

    expect(screen.queryByLabelText(new RegExp(t.mailChangeLabel))).not.toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: t.mailStopLabel }))
    await user.click(screen.getByRole('button', { name: t.save }))

    await waitFor(() => expect(guestRsvpUpdate).toHaveBeenCalled())
    expect(guestRsvpUpdate.mock.calls[0]?.[2]).toHaveProperty('email', null)
  })

  it('leaves the address as it is when the change touches nothing of it', async () => {
    const user = userEvent.setup()
    const guestRsvpUpdate = vi.fn(
      async (_token: string, _edit: string, _input: GuestRsvpInput) => ({
        rsvp: aGuestOwnRsvp({ name: 'Léa Martin' }),
        mail: { masked: 'l***@example.test' },
      }),
    )
    render({ ...own('l***@example.test'), guestRsvpUpdate })
    await user.click(await screen.findByRole('button', { name: t.edit }))

    await user.click(screen.getByRole('button', { name: t.save }))

    await waitFor(() => expect(guestRsvpUpdate).toHaveBeenCalled())
    expect(guestRsvpUpdate.mock.calls[0]?.[2]).not.toHaveProperty('email')
  })
})
