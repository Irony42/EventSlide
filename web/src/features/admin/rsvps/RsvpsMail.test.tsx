import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError } from '../../../lib/http'
import { fr } from '../../../lib/i18n/fr'
import type { Api } from '../../../lib/api/client'
import type { RsvpListResponseDto } from '../../../lib/api/dto'
import { FakeEventSource } from '../../../testing/fakeEventSource'
import {
  anAbout,
  anRsvp,
  anRsvpStats,
  aRsvpSettings,
  fakeApi,
  renderWithProviders,
} from '../../../testing/renderWithProviders'
import { RsvpsPage } from './RsvpsPage'

/**
 * What the host learns of the guests' addresses (spec 45): a switch, a count and an envelope on the replies that
 * gave one. **Never an address.**
 */

const text = fr.rsvp.list

const list = (overrides: Partial<RsvpListResponseDto> = {}): RsvpListResponseDto => ({
  rsvpForm: aRsvpSettings({ enabled: true, state: 'open' }),
  rsvps: [
    anRsvp({ id: 'r-lea', name: 'Léa Martin', hasMail: true }),
    anRsvp({ id: 'r-tom', name: 'Tom Durand', hasMail: false }),
  ],
  stats: anRsvpStats({ yes: { responses: 2, people: 6, adults: 4, kids: 2 } }),
  unseen: 0,
  rsvpDigest: false,
  mailCount: 1,
  guestMails: true,
  ...overrides,
})

const boxMails = (on: boolean) =>
  vi.fn(async () => anAbout({ features: { ...anAbout().features, guestMail: on } }))

const render = (response: RsvpListResponseDto, guestMail = true, extra: Partial<Api> = {}) =>
  renderWithProviders(<RsvpsPage />, {
    api: fakeApi({ rsvps: vi.fn(async () => response), about: boxMails(guestMail), ...extra }),
    route: '/admin/events/camille-et-sacha/rsvps',
    path: '/admin/events/:slug/rsvps',
  })

beforeEach(() => {
  FakeEventSource.reset()
  vi.stubGlobal('EventSource', FakeEventSource)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the guests’ mails on the replies page (spec 45)', () => {
  it('shows an envelope on the replies that gave an address, and on no other', async () => {
    render(list())

    const table = await screen.findByRole('table')
    expect(within(table).getAllByRole('img', { name: text.mailIcon })).toHaveLength(1)
    const lea = within(table).getByRole('row', { name: /Léa Martin/ })
    expect(within(lea).getByRole('img', { name: text.mailIcon })).toBeInTheDocument()
    const tom = within(table).getByRole('row', { name: /Tom Durand/ })
    expect(within(tom).queryByRole('img', { name: text.mailIcon })).toBeNull()
  })

  it('offers the switch and counts the guests who will be written to, on a box that sends mail to guests', async () => {
    render(list({ mailCount: 42 }))

    const box = await screen.findByRole('checkbox', { name: text.mailToggleLabel })
    expect(box).toBeChecked()
    expect(screen.getByText(text.mailCount(42))).toBeInTheDocument()
  })

  it('says one guest, and none, in the singular and in the negative', async () => {
    const { unmount } = render(list({ mailCount: 1 }))
    expect(await screen.findByText(text.mailCountOne)).toBeInTheDocument()
    unmount()

    render(list({ mailCount: 0 }))
    expect(await screen.findByText(text.mailCountNone)).toBeInTheDocument()
  })

  it('offers no switch, and keeps the old line, on a box that sends no mail to guests', async () => {
    render(list(), false)

    await screen.findByRole('table')
    expect(screen.queryByRole('checkbox', { name: text.mailToggleLabel })).toBeNull()
    expect(await screen.findByText(text.notifyNoEmail)).toBeInTheDocument()
  })

  it('switches the mails off through the invitation, at once', async () => {
    const saveGuestInvite = vi.fn(async () => ({}) as never)
    render(list(), true, { saveGuestInvite })
    const user = userEvent.setup()

    await user.click(await screen.findByRole('checkbox', { name: text.mailToggleLabel }))

    await waitFor(() =>
      expect(saveGuestInvite).toHaveBeenCalledWith('camille-et-sacha', { guestMails: false }),
    )
    expect(screen.getByRole('checkbox', { name: text.mailToggleLabel })).not.toBeChecked()
  })

  it('says so when the choice could not be saved, and leaves the box as it was', async () => {
    const saveGuestInvite = vi.fn(async () => {
      throw new ApiError(500, 'internal.error', {})
    })
    render(list(), true, { saveGuestInvite })
    const user = userEvent.setup()

    await user.click(await screen.findByRole('checkbox', { name: text.mailToggleLabel }))

    expect(await screen.findByRole('alert')).toHaveTextContent(text.mailFailed)
    expect(screen.getByRole('checkbox', { name: text.mailToggleLabel })).toBeChecked()
  })
})
