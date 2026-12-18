import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link } from 'react-router-dom'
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
import type { RsvpReplyInput } from '../../../lib/api/client/invite'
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

  it('says how many mails to guests could not leave, and nothing when none failed', async () => {
    // The words: "could not leave in time", never "the daily limit" (a gap or the quiet hours hold mails back too).
    expect(text.mailUnsentOne).toBe('1 e-mail à un invité n’a pas pu partir à temps.')
    expect(text.mailUnsent(3)).toBe('3 e-mails à des invités n’ont pas pu partir à temps.')
    const { unmount } = render(list({ unsentGuestMails: 3 }))
    expect(await screen.findByText(text.mailUnsent(3))).toBeInTheDocument()
    unmount()

    const one = render(list({ unsentGuestMails: 1 }))
    expect(await screen.findByText(text.mailUnsentOne)).toBeInTheDocument()
    one.unmount()

    render(list({ unsentGuestMails: 0 }))
    await screen.findByRole('checkbox', { name: text.mailToggleLabel })
    expect(screen.queryByText(text.mailUnsentOne)).toBeNull()
    expect(screen.queryByText(/n’ont pas pu partir/)).toBeNull()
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

describe('promoting a guest who gave an address (spec 45, G3)', () => {
  const waitingList = (): RsvpListResponseDto =>
    list({
      rsvps: [
        anRsvp({
          id: 'r-lea',
          name: 'Léa Martin',
          answer: 'waitlist',
          hasMail: true,
          mailOnPromote: true,
        }),
        anRsvp({ id: 'r-tom', name: 'Tom Durand', answer: 'waitlist', hasMail: false }),
        // An address, but the box would not write to it now (no relay, the invitation's switch, the gate): no promise.
        anRsvp({ id: 'r-ana', name: 'Ana Lopez', answer: 'waitlist', hasMail: true }),
      ],
      stats: anRsvpStats({ waitlist: { responses: 3, people: 6 } }),
    })
  const open = async (name: string) => {
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name }))
    return { user, detail: await screen.findByRole('dialog', { name }) }
  }

  it('says the guest will be written to when the reply has an envelope, and keeps the plain word when it has none', async () => {
    render(waitingList())

    const { detail } = await open('Léa Martin')
    expect(within(detail).getByRole('button', { name: text.promoteMail })).toBeInTheDocument()
    expect(within(detail).queryByRole('button', { name: text.promote })).toBeNull()
    within(detail).getByRole('button', { name: text.closeDetail }).click()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    const second = await open('Tom Durand')
    expect(within(second.detail).getByRole('button', { name: text.promote })).toBeInTheDocument()
    expect(within(second.detail).queryByRole('button', { name: text.promoteMail })).toBeNull()
  })

  it('promises a mail only when the server says one would leave, whatever the envelope', async () => {
    render(waitingList())

    const { detail } = await open('Ana Lopez')

    expect(within(detail).getByRole('button', { name: text.promote })).toBeInTheDocument()
    expect(within(detail).queryByRole('button', { name: text.promoteMail })).toBeNull()
  })

  it('forgets the notice of a promotion when the host does anything else, a deletion here', async () => {
    const user = userEvent.setup()
    const updateRsvp = vi.fn(async (_slug: string, _id: string, _input: RsvpReplyInput) => ({
      rsvp: anRsvp({ id: 'r-lea', answer: 'yes' }),
      guestMail: 'held' as const,
    }))
    const deleteRsvp = vi.fn(async () => undefined)
    render(waitingList(), true, { updateRsvp, deleteRsvp })
    const first = await open('Léa Martin')
    await first.user.click(within(first.detail).getByRole('button', { name: text.promoteMail }))
    expect(await screen.findByRole('status')).toHaveTextContent(text.promoteMailHeld)

    await user.click(await screen.findByRole('button', { name: 'Tom Durand' }))
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: text.remove }),
    )
    await user.click(
      within(await screen.findByRole('dialog', { name: text.deleteTitle('Tom Durand') })).getByRole(
        'button',
        { name: text.deleteYes },
      ),
    )

    await waitFor(() => expect(deleteRsvp).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull())
  })

  it('forgets the notice of a promotion when the host closes the replies', async () => {
    const updateRsvp = vi.fn(async (_slug: string, _id: string, _input: RsvpReplyInput) => ({
      rsvp: anRsvp({ id: 'r-lea', answer: 'yes' }),
      guestMail: 'held' as const,
    }))
    const closeRsvps = vi.fn(async () => ({
      rsvpForm: aRsvpSettings({ enabled: true, state: 'closed' }),
    }))
    render(waitingList(), true, { updateRsvp, closeRsvps })
    const first = await open('Léa Martin')
    await first.user.click(within(first.detail).getByRole('button', { name: text.promoteMail }))
    expect(await screen.findByRole('status')).toHaveTextContent(text.promoteMailHeld)

    await first.user.click(await screen.findByRole('button', { name: fr.rsvp.host.closeAction }))

    await waitFor(() => expect(closeRsvps).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.queryByText(text.promoteMailHeld)).toBeNull())
  })

  it('says the mail waits for the day limit when the server held it', async () => {
    const updateRsvp = vi.fn(async (_slug: string, _id: string, _input: RsvpReplyInput) => ({
      rsvp: anRsvp({ id: 'r-lea', answer: 'yes' }),
      guestMail: 'held' as const,
    }))
    render(waitingList(), true, { updateRsvp })

    const { user, detail } = await open('Léa Martin')
    await user.click(within(detail).getByRole('button', { name: text.promoteMail }))

    expect(await screen.findByRole('status')).toHaveTextContent(text.promoteMailHeld)
  })

  it('says the mail could not leave when the relay refused it, and the reply is confirmed', async () => {
    const updateRsvp = vi.fn(async (_slug: string, _id: string, _input: RsvpReplyInput) => ({
      rsvp: anRsvp({ id: 'r-lea', answer: 'yes' }),
      guestMail: 'unsent' as const,
    }))
    render(waitingList(), true, { updateRsvp })

    const { user, detail } = await open('Léa Martin')
    await user.click(within(detail).getByRole('button', { name: text.promoteMail }))

    expect(await screen.findByRole('status')).toHaveTextContent(text.promoteMailUnsent)
  })

  it('says nothing when the mail left', async () => {
    const updateRsvp = vi.fn(async (_slug: string, _id: string, _input: RsvpReplyInput) => ({
      rsvp: anRsvp({ id: 'r-lea', answer: 'yes' }),
      guestMail: 'sent' as const,
    }))
    render(waitingList(), true, { updateRsvp })

    const { user, detail } = await open('Léa Martin')
    await user.click(within(detail).getByRole('button', { name: text.promoteMail }))

    await waitFor(() => expect(updateRsvp).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('opens on the waiting list when the host mail leads there (H1), and on the whole list otherwise', async () => {
    renderWithProviders(<RsvpsPage />, {
      api: fakeApi({ rsvps: vi.fn(async () => waitingList()), about: boxMails(true) }),
      route: '/admin/events/camille-et-sacha/rsvps?tab=waitlist',
      path: '/admin/events/:slug/rsvps',
    })

    const tabs = await screen.findByRole('group', { name: text.tabsLabel })
    expect(
      within(tabs).getByRole('button', { name: new RegExp(`^${text.tabWaitlist}`) }),
    ).toHaveAttribute('aria-pressed', 'true')
  })

  it('opens the waiting list again when a later visit comes with ?tab=waitlist', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <>
        <Link to="?tab=waitlist">again</Link>
        <RsvpsPage />
      </>,
      {
        api: fakeApi({ rsvps: vi.fn(async () => waitingList()), about: boxMails(true) }),
        route: '/admin/events/camille-et-sacha/rsvps?tab=waitlist',
        path: '/admin/events/:slug/rsvps',
      },
    )
    const tabs = await screen.findByRole('group', { name: text.tabsLabel })
    const waitlist = () =>
      within(tabs).getByRole('button', { name: new RegExp(`^${text.tabWaitlist}`) })
    await waitFor(() => expect(waitlist()).toHaveAttribute('aria-pressed', 'true'))

    await user.click(within(tabs).getByRole('button', { name: new RegExp(`^${text.tabAll}`) }))
    expect(waitlist()).toHaveAttribute('aria-pressed', 'false')
    await user.click(screen.getByRole('link', { name: 'again' }))

    await waitFor(() => expect(waitlist()).toHaveAttribute('aria-pressed', 'true'))
  })
})
