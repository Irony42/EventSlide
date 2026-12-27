import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import { EventRoutes } from '../testing/eventRoutes'
import { fr } from '../../../lib/i18n/fr'
import { FakeEventSource } from '../../../testing/fakeEventSource'
import { flushPromises } from '../../../testing/flushPromises'
import {
  aMission,
  anEventDto,
  eventSettings,
  fakeApi,
  renderWithProviders,
} from '../../../testing/renderWithProviders'
import { aRevealBlock } from '../../../testing/revealFixtures'
import type { EventDto } from '../../../lib/api/dto'

/** A suspended client's event is read and nothing else: no page offers what the server refuses. */
const renderAt = (path: string, event: Partial<EventDto> = {}) => {
  const api = fakeApi({
    getEvent: vi.fn(async () => anEventDto({ status: 'live', suspended: true, ...event })),
    listMissions: vi.fn(async () => ({ items: [aMission({ prompt: 'Un selfie' })] })),
    listGuests: vi.fn(async () => ({
      items: [
        {
          id: 'guest-1',
          displayName: 'Léa',
          joinedAt: '2026-06-01T10:00:00.000Z',
          lastSeenAt: '2026-06-01T10:00:00.000Z',
          photoCount: 2,
          revoked: false,
        },
      ],
      activeCount: 0,
    })),
    // An available bot and a linked group: without them there is nothing to take away.
    channels: vi.fn(async () => ({
      available: true,
      botUsername: 'fete_bot',
      allowed: true,
      readsAllMessages: true,
      bindings: [
        {
          id: 'binding-1',
          channel: 'telegram' as const,
          title: 'Les cousins',
          boundAt: '2026-06-01T10:00:00.000Z',
          photoCount: 4,
        },
      ],
    })),
    listModeratorInvitations: vi.fn(async () => ({
      items: [
        {
          id: 'inv-1',
          email: 'nouveau@example.com',
          delivery: 'link' as const,
          role: 'moderator' as const,
          createdAt: '2026-06-20T10:00:00.000Z',
          expiresAt: '2026-06-27T10:00:00.000Z',
        },
      ],
    })),
    listModerators: vi.fn(async () => ({
      items: [
        {
          userId: 'user-2',
          email: 'lea@example.com',
          displayName: null,
          role: 'moderator' as const,
          grantedAt: '2026-06-01T10:00:00.000Z',
        },
      ],
    })),
  })
  renderWithProviders(<EventRoutes />, { api, route: `/admin/events/camille-et-sacha/${path}` })
  return api
}

const suspendedSentence = () => screen.findByText(fr.errors['client.suspended'])

beforeEach(() => {
  FakeEventSource.reset()
  vi.stubGlobal('EventSource', FakeEventSource)
})
afterEach(() => vi.unstubAllGlobals())

describe('the pages of a suspended client’s event', () => {
  it('offers no new code, no rehearsal and no invitation on the access page', async () => {
    renderAt('access')

    expect(await suspendedSentence()).toBeVisible()
    expect(screen.queryByRole('button', { name: fr.admin.rotateJoinCode })).toBeNull()
    // In the card: the menu beside it keeps the rehearsal's entry, whose page says why it is refused.
    const card = within(
      screen.getByRole('heading', { name: fr.admin.accessTitle }).closest('section')!,
    )
    expect(card.queryByRole('link', { name: fr.preparation.testLink })).toBeNull()
    expect(card.queryByRole('link', { name: fr.guestInvite.host.title })).toBeNull()
  })

  it('reads the missions and changes none', async () => {
    renderAt('missions')

    expect(await screen.findByText('Un selfie')).toBeVisible()
    expect(await suspendedSentence()).toBeVisible()
    expect(screen.getByRole('button', { name: fr.admin.missionAdd })).toBeDisabled()
    expect(screen.getByRole('button', { name: /^Supprimer/ })).toBeDisabled()
    expect(screen.queryByText(fr.admin.missionIdeas.title)).toBeNull()
    expect(screen.queryByText(fr.errors['event.immutable'])).toBeNull()
  })

  it('reads the moderators and invites or removes nobody', async () => {
    renderAt('moderators')

    expect(await screen.findByText('lea@example.com')).toBeVisible()
    expect(await suspendedSentence()).toBeVisible()
    expect(screen.queryByRole('button', { name: fr.admin.revokeModerator })).toBeNull()
    expect(screen.queryByRole('button', { name: fr.admin.makeCohost })).toBeNull()
    expect(screen.queryByLabelText(fr.admin.moderatorEmail)).toBeNull()
    expect(screen.getByText('nouveau@example.com')).toBeVisible()
    expect(screen.queryByRole('button', { name: fr.admin.invitationNewLink })).toBeNull()
    expect(screen.queryByRole('button', { name: fr.admin.invitationCancel })).toBeNull()
  })

  it('lists the guests with no way to remove one', async () => {
    renderAt('guests')

    expect(await screen.findByText('Léa')).toBeVisible()
    expect(await suspendedSentence()).toBeVisible()
    expect(screen.queryByRole('button', { name: fr.admin.guestActions('Léa') })).toBeNull()
  })

  it('offers no group to bind and none to unlink', async () => {
    renderAt('telegram', { settings: eventSettings({ allowTelegram: true }) })

    expect(await suspendedSentence()).toBeVisible()
    expect(await screen.findByText('Les cousins')).toBeVisible()
    expect(screen.queryByRole('button', { name: fr.channels.unlink })).toBeNull()
    expect(screen.queryByText(fr.channels.step2)).toBeNull()
    expect(screen.queryByText(fr.channels.notLive)).toBeNull()
  })

  it('offers no early reveal', async () => {
    renderAt('reveal', { reveal: { ...aRevealBlock(), readyCount: 1 } })

    expect(await suspendedSentence()).toBeVisible()
    expect(screen.getByRole('heading', { name: fr.reveal.title })).toBeVisible()
    // By its text, not its role: a button only marked `hidden` still shows on screen.
    expect(screen.queryByText(fr.reveal.revealNow)).toBeNull()
    expect(screen.queryByText(fr.reveal.editTime)).toBeNull()
  })

  it('offers neither the deletion nor the shared link beside an offboarded album', async () => {
    const api = renderAt('album', {
      status: 'closed',
      purge: {
        at: '2027-02-01T00:00:00.000Z',
        notice: null,
        offboarding: true,
        voices: { secret: 0, pending: 0 },
        serverNowMs: Date.now(),
      },
    })

    expect(await suspendedSentence()).toBeVisible()
    await flushPromises()
    expect(screen.queryByRole('heading', { name: fr.eventMenu.dangerTitle })).toBeNull()
    expect(
      screen.queryAllByRole('link').filter((link) => link.getAttribute('href')?.endsWith('/share')),
    ).toEqual([])
    expect(api.guestInviteCancellation).not.toHaveBeenCalled()
  })

  it.each([
    ['invitations', 'invitations'],
    ['rsvps', 'rsvps'],
    ['test', 'rehearsal'],
    ['remote', 'remote'],
    ['book', 'book'],
    ['stats', 'stats'],
  ] as const)(
    'says the account is suspended on « %s », without drawing the page or a retry',
    async (path, section) => {
      renderAt(path)

      expect(await suspendedSentence()).toBeVisible()
      expect(screen.getByRole('heading', { name: fr.eventMenu.sections[section] })).toBeVisible()
      expect(screen.queryByText(/ page$|^unknown /)).toBeNull()
      expect(screen.queryByRole('button', { name: fr.app.retry })).toBeNull()
    },
  )

  it('counts nothing as waiting, and reads no message queue', async () => {
    const api = renderAt('during', {
      pendingCount: 2,
      unseenRsvps: 3,
      settings: eventSettings({ allowGuestbook: true }),
    })

    await screen.findByRole('heading', { name: new RegExp(fr.eventMenu.moments.during) })
    await flushPromises()
    // The phone's tab bar is hidden at this width, and a hidden landmark has no name to ask for.
    const bar = document.querySelector<HTMLElement>(`nav[aria-label="${fr.eventMenu.tabBar}"]`)
    const tabs = within(bar!).getAllByRole('link', { hidden: true })
    expect(tabs).toHaveLength(4)
    for (const link of [...screen.getAllByRole('link'), ...tabs]) {
      expect(link).not.toHaveTextContent(/[23]/)
    }
    expect(api.guestbookQueue).not.toHaveBeenCalled()
  })

  it('counts no reply as new beside the menu entry', async () => {
    renderAt('rsvps', { unseenRsvps: 3 })

    await suspendedSentence()
    const menu = within(screen.getByRole('navigation', { name: fr.eventMenu.label }))
    const entry = menu.getByRole('link', { name: new RegExp(fr.eventMenu.sections.rsvps) })
    expect(entry).not.toHaveTextContent(/3/)
  })
})
