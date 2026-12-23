import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
import { unseenLabel } from '../../../lib/rsvp/rsvpList'
import {
  anEventDto,
  eventSettings,
  fakeApi,
  renderWithProviders,
} from '../../../testing/renderWithProviders'
import { QUIET_VOICE_BOOK } from '../../../testing/guestbookVoiceFixtures'
import type { Api } from '../../../lib/api/client'
import type { EventDto } from '../../../lib/api/dto'
import { EventRoutes } from '../testing/eventRoutes'

/** What waits, as the menu around an event's pages counts it (spec 54): surface, the host. */

afterEach(() => window.sessionStorage.clear())

const book = (pendingCount: number) => ({ items: [], pendingCount, ...QUIET_VOICE_BOOK })

const apiWith = (
  event: Partial<EventDto>,
  guestbookQueue: Api['guestbookQueue'] = vi.fn(async () => book(2)),
): Api =>
  fakeApi({
    getEvent: vi.fn(async () =>
      anEventDto({ settings: eventSettings({ allowGuestbook: true }), ...event }),
    ),
    guestbookQueue,
  })

const renderAt = (page: string, api: Api) =>
  renderWithProviders(<EventRoutes />, {
    api,
    route: '/admin/events/camille-et-sacha' + page,
  })

const menu = () => screen.findByRole('navigation', { name: fr.eventMenu.label })

const guestbookEntry = (within_: HTMLElement) =>
  within(within_).getByRole('link', { name: new RegExp(`^${fr.eventMenu.sections.guestbook}`) })

const read = (element: HTMLElement): string => (element.textContent ?? '').replace(/\s/g, ' ')
const said = (sentence: string): string => sentence.replace(/\s/g, ' ')

describe('what waits, counted by the event’s menu', () => {
  it('says photos, messages and replies on the workshop’s « Menu » button', async () => {
    renderAt('/print', apiWith({ pendingCount: 4, unseenRsvps: 1 }))

    const button = await screen.findByRole('button', { name: new RegExp(fr.eventMenu.open) })
    await waitFor(() =>
      expect(read(button)).toContain(said(fr.moderation.messagesPendingAnnounce(2))),
    )
    expect(read(button)).toContain(said(fr.moderation.pending(4)))
    expect(read(button)).toContain(said(unseenLabel(1, fr.rsvp.list)))
    expect(within(button).getByText('7')).toBeInTheDocument()
  })

  it('reads the count of messages again when the host moves to another page', async () => {
    const queue = vi.fn(async () => book(1))
    queue.mockResolvedValueOnce(book(2))
    renderAt('', apiWith({}, queue))
    const nav = await menu()
    await waitFor(() =>
      expect(read(guestbookEntry(nav))).toContain(said(fr.moderation.messagesPendingAnnounce(2))),
    )

    await userEvent.click(
      within(nav).getByRole('link', { name: fr.eventMenu.sections.announcements }),
    )

    await waitFor(() =>
      expect(read(guestbookEntry(nav))).toContain(said(fr.moderation.messagesPendingAnnounce(1))),
    )
  })

  it('reads it again when the tab comes back into view', async () => {
    const queue = vi.fn(async () => book(2))
    renderAt('', apiWith({}, queue))
    await menu()
    await waitFor(() => expect(queue).toHaveBeenCalledTimes(1))

    fireEvent(window, new Event('focus'))

    await waitFor(() => expect(queue).toHaveBeenCalledTimes(2))
  })

  it('counts nothing on an archived event, where no message can be decided', async () => {
    const queue = vi.fn(async () => book(2))
    renderAt('/album', apiWith({ status: 'archived' }, queue))
    await menu()
    await screen.findByRole('heading', { level: 1 })

    expect(queue).not.toHaveBeenCalled()
  })

  it('carries the messages on the phone’s page of the evening', async () => {
    renderAt('/during', apiWith({}))

    const page = (
      await screen.findByRole('heading', {
        level: 1,
        name: new RegExp(fr.eventMenu.moments.during),
      })
    ).closest('div')
    if (page === null) throw new Error('no page')

    await waitFor(() =>
      expect(read(guestbookEntry(page))).toContain(said(fr.moderation.messagesPendingAnnounce(2))),
    )
  })

  it('folds the evening again when the guided tour is left for another page', async () => {
    renderAt('', apiWith({ status: 'draft' }))
    const nav = await menu()
    await userEvent.click(screen.getByRole('button', { name: fr.admin.tourButton }))
    await screen.findByRole('dialog')
    const moderate = () => nav.querySelector('[data-tour="moderate"]')
    expect(moderate()).toBeVisible()

    fireEvent.click(within(nav).getByRole('link', { name: fr.eventMenu.sections.appearance }))

    await waitFor(() => expect(moderate()).not.toBeVisible())
  })
})
