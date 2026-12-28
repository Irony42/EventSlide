import { DEFAULT_EVENT_THEME } from '../../design-system/eventTheme'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DashboardPage } from './DashboardPage'
import { dashboardOrder } from './dashboardOrder'
import { ApiError } from '../../lib/http'
import { formatBytes } from '../../lib/format'
import { fr } from '../../lib/i18n/fr'
import {
  aClientLimits,
  anEventDto,
  anAbout,
  fakeApi,
  renderWithProviders,
} from '../../testing/renderWithProviders'
import type { Api } from '../../lib/api/client'
import type { ClientLimitsDto, EventSummaryDto } from '../../lib/api/dto'

/** The harness has no summary factory: `GET /api/events` answers with these. */
const aSummary = (overrides: Partial<EventSummaryDto> = {}): EventSummaryDto => ({
  id: 'event-1',
  slug: 'camille-et-sacha',
  name: 'Camille & Sacha',
  status: 'live',
  photoCount: 42,
  pendingCount: 0,
  publishedCount: 0,
  guestCount: 18,
  usedBytes: 2_400_000,
  createdAt: '2026-06-20T21:04:11.031Z',
  theme: DEFAULT_EVENT_THEME,
  role: 'owner',
  ...overrides,
})

/** Testing Library folds every kind of space in rendered text down to a plain one. */
const spaced = (value: string) => value.replace(/\s/g, ' ')

/** The last button carrying a label is the one inside the dialog that just opened. */
const inDialog = (name: string): HTMLElement => {
  const buttons = screen.getAllByRole('button', { name })
  const last = buttons[buttons.length - 1]
  if (last === undefined) throw new Error(`no button named ${name}`)
  return last
}

const renderDashboard = (api: Api) =>
  renderWithProviders(<DashboardPage />, { api, route: '/admin' })

describe('DashboardPage', () => {
  it('says it is working while the list loads', () => {
    const api = fakeApi({
      listEvents: vi.fn(() => new Promise<{ items: readonly EventSummaryDto[] }>(() => {})),
    })

    renderDashboard(api)

    expect(screen.getByRole('status')).toHaveTextContent(fr.admin.loading)
  })

  it('gives a new host something to do when they have no events yet', async () => {
    // This is the first screen a new host ever sees, and 1.0 showed them an empty page.
    renderDashboard(fakeApi())

    expect(await screen.findByText(fr.admin.eventsEmpty)).toBeVisible()
    expect(screen.getByText(fr.preparation.firstEvent.hint)).toBeVisible()
    const call = screen.getAllByRole('link', { name: fr.admin.newEvent })
    expect(call[call.length - 1]).toHaveAttribute('href', '/admin/events/new')
  })

  // Revue UX 07/12, H14.
  it('draws "Nouvel évènement" as a button, and keeps the event name a link', async () => {
    renderDashboard(
      fakeApi({ listEvents: vi.fn(async () => ({ items: [aSummary({ status: 'live' })] })) }),
    )

    const create = await screen.findByRole('link', { name: fr.admin.newEvent })
    expect(create.className).toContain('newEvent')
    expect(create.className).toContain('button')
    expect(screen.getByRole('link', { name: 'Camille & Sacha' })).toHaveAttribute(
      'href',
      '/admin/events/camille-et-sacha',
    )
  })

  it('says nothing of storage on an event that holds nothing yet', async () => {
    renderDashboard(
      fakeApi({
        listEvents: vi.fn(async () => ({ items: [aSummary({ status: 'draft', usedBytes: 0 })] })),
      }),
    )

    await screen.findByText(fr.admin.statusDraft)
    expect(screen.queryByText(spaced(fr.admin.storage(formatBytes(0, 'fr'))))).toBeNull()
  })

  it('names the failure and offers a retry rather than showing an empty list', async () => {
    const listEvents = vi.fn(async () => ({ items: [aSummary()] }))
    listEvents.mockRejectedValueOnce(ApiError.network())
    const api = fakeApi({ listEvents })

    renderDashboard(api)

    expect(await screen.findByRole('alert')).toHaveTextContent(fr.errors.network)
    expect(screen.queryByText(fr.admin.eventsEmpty)).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: fr.app.retry }))

    expect(await screen.findByRole('link', { name: 'Camille & Sacha' })).toBeVisible()
  })

  it('shows each event with its status, its figures and the storage it uses', async () => {
    const api = fakeApi({
      listEvents: vi.fn(async () => ({
        items: [
          aSummary({ pendingCount: 7 }),
          aSummary({ id: 'event-2', slug: 'gala', name: 'Gala annuel', status: 'draft' }),
        ],
      })),
    })

    renderDashboard(api)

    expect(await screen.findByRole('link', { name: 'Camille & Sacha' })).toHaveAttribute(
      'href',
      '/admin/events/camille-et-sacha',
    )
    expect(screen.getByText(fr.admin.statusLive)).toBeVisible()
    expect(screen.getByText(fr.admin.statusDraft)).toBeVisible()
    expect(screen.getAllByText(fr.admin.photos(42))[0]).toBeVisible()
    expect(screen.getAllByText(fr.admin.guests(18))[0]).toBeVisible()
    expect(screen.getByText(fr.moderation.pending(7))).toBeVisible()
    expect(
      screen.getAllByText(spaced(fr.admin.storage(formatBytes(2_400_000, 'fr'))))[0],
    ).toBeVisible()
  })

  it('offers only the lifecycle actions the event’s status allows', async () => {
    const api = fakeApi({
      listEvents: vi.fn(async () => ({ items: [aSummary({ status: 'draft' })] })),
    })

    renderDashboard(api)

    expect(await screen.findByRole('button', { name: fr.admin.goLive })).toBeVisible()
    expect(screen.getByRole('button', { name: fr.admin.archiveEvent })).toBeVisible()
    // A draft has nothing to close, nothing to moderate and no wall that can open (revue UX 07/12, H14).
    expect(screen.queryByRole('button', { name: fr.admin.closeEvent })).toBeNull()
    expect(screen.queryByRole('link', { name: fr.admin.openWall })).toBeNull()
    expect(screen.queryByRole('link', { name: fr.admin.openModeration })).toBeNull()
    // The way to see its screen is the rehearsal.
    expect(screen.getByRole('link', { name: fr.preparation.testLink })).toHaveAttribute(
      'href',
      '/admin/events/camille-et-sacha/test',
    )
  })

  it('does not offer to archive a live event beside the button that ends it', async () => {
    const api = fakeApi({
      listEvents: vi.fn(async () => ({ items: [aSummary({ status: 'live' })] })),
    })

    renderDashboard(api)

    expect(await screen.findByRole('button', { name: fr.admin.closeEvent })).toBeVisible()
    expect(screen.queryByRole('button', { name: fr.admin.archiveEvent })).toBeNull()
  })

  it('puts the ways in before the buttons that change the state', async () => {
    const api = fakeApi({
      listEvents: vi.fn(async () => ({ items: [aSummary({ status: 'live' })] })),
    })

    renderDashboard(api)

    const moderate = await screen.findByRole('link', { name: fr.admin.openModeration })
    const close = screen.getByRole('button', { name: fr.admin.closeEvent })
    // A thumb that aims at "Moderate" must not land on the button that ends the evening.
    expect(moderate.compareDocumentPosition(close) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('offers a moderator no lifecycle button: every one would be answered 403', async () => {
    const api = fakeApi({
      listEvents: vi.fn(async () => ({
        items: [aSummary({ status: 'live', role: 'moderator', pendingCount: 3 })],
      })),
    })

    renderDashboard(api)

    expect(await screen.findByRole('link', { name: 'Camille & Sacha' })).toBeVisible()
    expect(screen.queryByRole('button', { name: fr.admin.closeEvent })).toBeNull()
    expect(screen.queryByRole('button', { name: fr.admin.archiveEvent })).toBeNull()
    expect(screen.queryByRole('button', { name: fr.admin.goLive })).toBeNull()
    // What a moderator is there for stays.
    expect(screen.getByRole('link', { name: fr.admin.openModeration })).toBeVisible()
    expect(screen.getByRole('link', { name: fr.admin.openWall })).toBeVisible()
  })

  it('decides each event by the role the caller holds in it, in one list', async () => {
    const api = fakeApi({
      listEvents: vi.fn(async () => ({
        items: [
          aSummary({ id: 'e1', slug: 'mariage', name: 'Mariage', status: 'draft', role: 'owner' }),
          aSummary({ id: 'e2', slug: 'gala', name: 'Gala', status: 'draft', role: 'moderator' }),
        ],
      })),
    })

    renderDashboard(api)

    await screen.findByRole('link', { name: 'Gala' })
    // One "Passer en direct" for the two events: the owner's.
    expect(screen.getAllByRole('button', { name: fr.admin.goLive })).toHaveLength(1)
  })

  it('opens the wall in a tab of its own, and says so without renaming the link', async () => {
    const api = fakeApi({
      listEvents: vi.fn(async () => ({ items: [aSummary({ status: 'live' })] })),
    })

    renderDashboard(api)

    const wall = await screen.findByRole('link', { name: fr.admin.openWall })
    expect(wall).toHaveAttribute('target', '_blank')
    expect(wall).toHaveAttribute('rel', 'noopener')
    expect(wall).toHaveAccessibleDescription(fr.about.opensInNewTab)
    // The moderation queue stays in the console's own tab.
    expect(screen.getByRole('link', { name: fr.admin.openModeration })).not.toHaveAttribute(
      'target',
    )
  })

  it('opens an event to guests and refreshes the figures from the server', async () => {
    const listEvents = vi
      .fn(async () => ({ items: [aSummary({ status: 'live' })] }))
      .mockResolvedValueOnce({ items: [aSummary({ status: 'draft' })] })
    const api = fakeApi({ listEvents })

    renderDashboard(api)
    await userEvent.click(await screen.findByRole('button', { name: fr.admin.goLive }))
    await userEvent.click(inDialog(fr.admin.goLive))

    expect(api.setEventStatus).toHaveBeenCalledWith('camille-et-sacha', 'live')
    expect(await screen.findByText(fr.admin.noticeOpened)).toBeVisible()
    await waitFor(() => expect(screen.getByText(fr.admin.statusLive)).toBeVisible())
  })

  it('asks before opening to guests, and sends nothing if the host backs out', async () => {
    const api = fakeApi({
      listEvents: vi.fn(async () => ({ items: [aSummary({ status: 'draft' })] })),
    })

    renderDashboard(api)
    await userEvent.click(await screen.findByRole('button', { name: fr.admin.goLive }))

    expect(
      screen.getByRole('dialog', { name: fr.admin.openTitle('Camille & Sacha') }),
    ).toBeVisible()
    expect(screen.getByText(fr.admin.openHint)).toBeVisible()
    expect(api.setEventStatus).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: fr.app.cancel }))

    expect(api.setEventStatus).not.toHaveBeenCalled()
  })

  it('says what archiving stops before it archives, and only archives on the answer', async () => {
    const listEvents = vi
      .fn(async () => ({ items: [aSummary({ status: 'archived' })] }))
      .mockResolvedValueOnce({ items: [aSummary({ status: 'closed' })] })
    const api = fakeApi({ listEvents })

    renderDashboard(api)
    await userEvent.click(await screen.findByRole('button', { name: fr.admin.archiveEvent }))

    const dialog = screen.getByRole('dialog', { name: fr.admin.archiveTitle('Camille & Sacha') })
    expect(dialog).toHaveAccessibleDescription(fr.admin.archiveHint)
    expect(api.setEventStatus).not.toHaveBeenCalled()

    await userEvent.click(inDialog(fr.admin.archiveEvent))

    expect(api.setEventStatus).toHaveBeenCalledWith('camille-et-sacha', 'archived')
    expect(await screen.findByText(fr.admin.noticeArchived)).toBeVisible()
  })

  it('asks before ending the evening, naming the photos still waiting, then says what that did', async () => {
    const api = fakeApi({
      listEvents: vi.fn(async () => ({ items: [aSummary({ status: 'live', pendingCount: 2 })] })),
    })

    renderDashboard(api)
    await userEvent.click(await screen.findByRole('button', { name: fr.admin.closeEvent }))

    const dialog = screen.getByRole('dialog', { name: fr.reveal.closeTitle('Camille & Sacha') })
    expect(dialog).toHaveAccessibleDescription(`${fr.admin.endHint} ${fr.admin.endHintPending(2)}`)
    expect(api.setEventStatus).not.toHaveBeenCalled()

    await userEvent.click(inDialog(fr.admin.closeEvent))

    expect(api.setEventStatus).toHaveBeenCalledWith('camille-et-sacha', 'closed')
    expect(await screen.findByText(fr.admin.noticeClosed)).toBeVisible()
  })

  it('leaves the evening live when the host answers Cancel to the end question', async () => {
    const api = fakeApi({
      listEvents: vi.fn(async () => ({ items: [aSummary({ status: 'live' })] })),
    })

    renderDashboard(api)
    await userEvent.click(await screen.findByRole('button', { name: fr.admin.closeEvent }))
    expect(screen.getByRole('dialog')).toHaveAccessibleDescription(fr.admin.endHint)
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: fr.app.cancel }),
    )

    expect(api.setEventStatus).not.toHaveBeenCalled()
  })

  it('reports a refused lifecycle change instead of pretending it worked', async () => {
    const api = fakeApi({
      listEvents: vi.fn(async () => ({ items: [aSummary({ status: 'draft' })] })),
      setEventStatus: vi.fn(() => Promise.reject(new ApiError(409, 'event.illegalTransition'))),
    })

    renderDashboard(api)
    await userEvent.click(await screen.findByRole('button', { name: fr.admin.goLive }))
    await userEvent.click(inDialog(fr.admin.goLive))

    expect(await screen.findByRole('alert')).toHaveTextContent(fr.errors['event.illegalTransition'])
    expect(screen.getByText(fr.admin.statusDraft)).toBeVisible()
  })

  it('does not offer moderation or a wall for an archived event', async () => {
    const api = fakeApi({
      listEvents: vi.fn(async () => ({
        items: [aSummary({ status: 'archived' })],
      })),
    })

    renderDashboard(api)

    await userEvent.click(await screen.findByRole('button', { name: fr.admin.archivedEvents(1) }))
    expect(screen.getByText(fr.admin.statusArchived)).toBeVisible()
    expect(screen.queryByRole('link', { name: fr.admin.openModeration })).toBeNull()
    expect(screen.queryByRole('link', { name: fr.admin.openWall })).toBeNull()
    expect(screen.queryByRole('button', { name: fr.admin.archiveEvent })).toBeNull()
  })

  it('keeps the summary’s storage figure without drawing a bar it cannot fill', async () => {
    // `GET /api/events` carries no quota, and a bar against an invented ceiling is a
    // number a host would make decisions on. The event page has the real quota.
    const api = fakeApi({ listEvents: vi.fn(async () => ({ items: [aSummary()] })) })

    renderDashboard(api)

    expect(
      await screen.findByText(spaced(fr.admin.storage(formatBytes(2_400_000, 'fr')))),
    ).toBeVisible()
    expect(screen.queryByRole('progressbar')).toBeNull()
  })
})

/**
 * The empty dashboard (G2-16 / P3-17): what a first event takes, in the order it is done. It is
 * generic on purpose and shown to every host, a self-hoster included: nothing in it depends on
 * `SITE_ADMIN`.
 */
describe('DashboardPage: the first event', () => {
  it('lists the three times of a first event, in words: the essentials, inviting, the day itself', async () => {
    renderDashboard(fakeApi())

    expect(await screen.findByText(fr.admin.eventsEmpty)).toBeVisible()
    const steps = screen.getAllByRole('listitem').map((item) => item.textContent)
    expect(steps).toEqual([
      fr.preparation.firstEvent.essentials,
      fr.preparation.firstEvent.invite,
      fr.preparation.firstEvent.dayOf,
    ])
  })

  it('does not show the steps once there is an event', async () => {
    renderDashboard(fakeApi({ listEvents: vi.fn(async () => ({ items: [aSummary()] })) }))

    expect(await screen.findByRole('link', { name: 'Camille & Sacha' })).toBeVisible()
    expect(screen.queryByText(fr.preparation.firstEvent.essentials)).toBeNull()
  })
})

/**
 * The client's own space on the dashboard (G2-16 / P3-17): the banner, the suspension screen,
 * and — with `SITE_ADMIN=off` — nothing at all, not even a request.
 */
describe('DashboardPage: a client’s limits', () => {
  const onBox = (limits: readonly ClientLimitsDto[], extra: Partial<Api> = {}) =>
    fakeApi({
      about: vi.fn(async () =>
        anAbout({
          features: {
            siteAdmin: true,
            forgotPassword: false,
            hostMail: false,
            signup: 'off',
            customSlugs: true,
            slugSuffix: 'none',
          },
          operator: { name: 'Pierre', contactEmail: 'ops@example.org' },
        }),
      ),
      myLimits: vi.fn(async () => ({ clients: limits })),
      ...extra,
    })

  it('asks nothing of a box with no client space, and shows nothing of one', async () => {
    const api = fakeApi()

    renderDashboard(api)

    expect(await screen.findByText(fr.admin.eventsEmpty)).toBeVisible()
    expect(api.myLimits).not.toHaveBeenCalled()
    expect(screen.queryByRole('region', { name: fr.clientSpace.bannerLabel })).toBeNull()
    expect(screen.queryByRole('link', { name: fr.clientSpace.spaceLink })).toBeNull()
  })

  it('warns a client that is close to a ceiling, and leads to its space and to its operator', async () => {
    const limits = aClientLimits({
      meters: [{ kind: 'events', used: 9, max: 10, level: 'warning' }],
    })

    renderDashboard(onBox([limits]))

    const banner = await screen.findByRole('region', { name: fr.clientSpace.bannerLabel })
    expect(banner).toHaveTextContent(fr.clientSpace.eventsMeter(9, 10))
    expect(screen.getByRole('link', { name: fr.clientSpace.contactAction })).toHaveAttribute(
      'href',
      'mailto:ops@example.org',
    )
    expect(screen.getByRole('link', { name: fr.clientSpace.spaceLink })).toHaveAttribute(
      'href',
      '/admin/client',
    )
  })

  it('does not lead an account with no client to a client space it does not have', async () => {
    // `SITE_ADMIN=on`, an account that belongs to no client: the link would open a space that
    // has nothing to say to it.
    renderDashboard(onBox([]))

    expect(await screen.findByText(fr.admin.eventsEmpty)).toBeVisible()
    expect(screen.queryByRole('link', { name: fr.clientSpace.spaceLink })).toBeNull()
    expect(screen.queryByText(fr.clientSpace.noLimits)).toBeNull()
  })

  it('shows nothing of a client under its lines, but still leads to its space', async () => {
    renderDashboard(onBox([aClientLimits()]))

    expect(await screen.findByRole('link', { name: fr.clientSpace.spaceLink })).toBeVisible()
    expect(screen.queryByRole('region', { name: fr.clientSpace.bannerLabel })).toBeNull()
  })

  it('tells a suspended client so, and no longer offers a new event, while the list stays readable', async () => {
    const api = onBox([aClientLimits({ suspended: true })], {
      listEvents: vi.fn(async () => ({ items: [aSummary()] })),
    })

    renderDashboard(api)

    const title = await screen.findByText(fr.clientSpace.suspendedTitle)
    expect(title.closest('[role="status"]')).toHaveTextContent(fr.clientSpace.suspendedBody)
    expect(screen.queryByRole('link', { name: fr.admin.newEvent })).toBeNull()
    expect(await screen.findByRole('link', { name: 'Camille & Sacha' })).toBeVisible()
  })

  it('offers nothing but the event itself on the card of a suspended client’s event', async () => {
    const api = onBox([aClientLimits({ suspended: true })], {
      listEvents: vi.fn(async () => ({ items: [aSummary({ suspended: true })] })),
    })

    renderDashboard(api)

    const card = await screen.findByRole('region', { name: 'Camille & Sacha' })
    expect(
      within(card)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual(['/admin/events/camille-et-sacha'])
    expect(within(card).queryByRole('button')).toBeNull()
  })

  it('goes on with the dashboard when the limits cannot be read', async () => {
    const api = onBox([], { myLimits: vi.fn(async () => Promise.reject(ApiError.network())) })

    renderDashboard(api)

    expect(await screen.findByText(fr.admin.eventsEmpty)).toBeVisible()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  describe('the carton on the list (spec 42)', () => {
    /** The selector `tokens.css` uses to re-skin the whole page when an ambiance is on it. */
    const pageWears = (ambiance: string) =>
      document.documentElement.matches(
        `:root:has(:where([data-event-ambiance="${ambiance}"]:not([data-template-preview])))`,
      )
    const AMBIANCES = ['guinguette', 'riviera', 'champs', 'bivouac', 'cabaret', 'noces'] as const

    it('dresses each card in its own ambiance as a preview, and leaves the page in its root look', async () => {
      const api = fakeApi({
        listEvents: vi.fn(async () => ({
          items: [
            aSummary({
              name: 'Soirée Riviera',
              theme: { ...DEFAULT_EVENT_THEME, ambiance: 'riviera' },
              startsAt: '2026-07-04T18:00:00.000Z',
            }),
            aSummary({
              id: 'event-2',
              slug: 'gala',
              name: 'Gala Cabaret',
              theme: { ...DEFAULT_EVENT_THEME, ambiance: 'cabaret' },
            }),
          ],
        })),
      })

      const { container } = renderDashboard(api)

      const first = await screen.findByRole('region', { name: 'Soirée Riviera' })
      const second = screen.getByRole('region', { name: 'Gala Cabaret' })
      expect(first).toHaveAttribute('data-event-ambiance', 'riviera')
      expect(second).toHaveAttribute('data-event-ambiance', 'cabaret')
      // A preview: without this marker `tokens.css` and `base.css` would re-skin the whole page.
      expect(first).toHaveAttribute('data-template-preview')
      expect(second).toHaveAttribute('data-template-preview')
      for (const ambiance of AMBIANCES) expect(pageWears(ambiance)).toBe(false)
      expect(
        container.querySelector('[data-event-ambiance]:not([data-template-preview])'),
      ).toBeNull()
      // No photograph under a card.
      expect(container.querySelector('[data-venue-ground]')).toBeNull()
    })

    it('says the day over the name only when the start is known', async () => {
      const api = fakeApi({
        listEvents: vi.fn(async () => ({
          items: [
            aSummary({ startsAt: '2026-07-04T18:00:00.000Z' }),
            aSummary({ id: 'event-2', slug: 'gala', name: 'Gala annuel' }),
          ],
        })),
      })

      renderDashboard(api)

      const dated = await screen.findByRole('region', { name: 'Camille & Sacha' })
      const undated = screen.getByRole('region', { name: 'Gala annuel' })
      expect(dated.querySelector('#event-day-event-1')).toHaveTextContent(/2026/)
      expect(undated.querySelector('#event-day-event-2')).toBeNull()
      // The medallion is decoration: the name is read once, from the link.
      expect(within(dated).getByRole('heading', { level: 2 })).toHaveTextContent('Camille & Sacha')
    })

    it('dates a card from the evening’s date only, read in the venue’s zone (spec 54)', async () => {
      const api = fakeApi({
        listEvents: vi.fn(async () => ({
          items: [
            aSummary({ scheduledOpenAt: '2026-12-21T16:00:00.000Z' }),
            aSummary({
              id: 'event-2',
              slug: 'gala',
              name: 'Gala annuel',
              // 13:00 UTC on 4 July is the 4th in Paris and already the 5th in Auckland.
              startsAt: '2026-07-04T13:00:00.000Z',
              timeZone: 'Pacific/Auckland',
            }),
          ],
        })),
      })

      renderDashboard(api)

      const opening = await screen.findByRole('region', { name: 'Camille & Sacha' })
      const dated = screen.getByRole('region', { name: 'Gala annuel' })
      expect(opening.querySelector('#event-day-event-1')).toBeNull()
      expect(dated.querySelector('#event-day-event-2')).toHaveTextContent('5 juillet 2026')
    })

    it('keeps the page in the ambiance of the only evening, and its card agrees', async () => {
      const theme = { ...DEFAULT_EVENT_THEME, ambiance: 'riviera' } as const
      const base = anEventDto()
      const api = fakeApi({
        listEvents: vi.fn(async () => ({ items: [aSummary({ theme })] })),
        getEvent: vi.fn(async () => anEventDto({ settings: { ...base.settings, theme } })),
      })

      renderDashboard(api)

      const card = await screen.findByRole('region', { name: 'Camille & Sacha' })
      await waitFor(() => expect(pageWears('riviera')).toBe(true))
      expect(card).toHaveAttribute('data-event-ambiance', 'riviera')
    })
  })

  describe('starting the next evening from one of them', () => {
    it('links the owner to the new-event form with the evening named', async () => {
      renderDashboard(
        fakeApi({ listEvents: vi.fn(async () => ({ items: [aSummary({ role: 'owner' })] })) }),
      )

      const link = await screen.findByRole('link', { name: fr.admin.duplicate.link })
      expect(link).toHaveAttribute('href', '/admin/events/new?from=camille-et-sacha')
    })

    it('does not offer it on an evening the host only moderates', async () => {
      renderDashboard(
        fakeApi({ listEvents: vi.fn(async () => ({ items: [aSummary({ role: 'moderator' })] })) }),
      )

      await screen.findByText('Camille & Sacha')
      expect(screen.queryByRole('link', { name: fr.admin.duplicate.link })).toBeNull()
    })
  })
})

describe('DashboardPage: the order of the list (spec 54, 5.3)', () => {
  // The page asks the real clock which drafts are still to come: these dates are read from here.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T18:00:00.000Z') })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  const evening = (name: string, overrides: Partial<EventSummaryDto>) =>
    aSummary({ id: name, slug: name, name, ...overrides })
  const list = [
    evening('archived', { status: 'archived', pendingCount: 3 }),
    evening('over-old', { status: 'closed', startsAt: '2026-05-01T12:00:00.000Z' }),
    evening('draft-undated', { status: 'draft' }),
    evening('draft-far', { status: 'draft', startsAt: '2027-09-01T12:00:00.000Z' }),
    evening('over-recent', { status: 'closed', startsAt: '2026-11-01T12:00:00.000Z' }),
    evening('draft-near', { status: 'draft', startsAt: '2027-01-01T12:00:00.000Z' }),
    evening('under-way', { status: 'live' }),
  ]
  const render = () =>
    renderDashboard(fakeApi({ listEvents: vi.fn(async () => ({ items: list })) }))
  const names = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)

  it('shows the evening under way, then the drafts by date, then the finished ones', async () => {
    render()
    await screen.findByRole('link', { name: 'under-way' })

    expect(names()).toEqual([
      'under-way',
      'draft-near',
      'draft-far',
      'draft-undated',
      'over-recent',
      'over-old',
    ])
  })

  it('folds the archived ones under their count, without what was waiting', async () => {
    render()
    const fold = await screen.findByRole('button', { name: fr.admin.archivedEvents(1) })
    expect(fold).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('link', { name: 'archived' })).toBeNull()

    await userEvent.click(fold)

    expect(screen.getByRole('link', { name: 'archived' })).toBeVisible()
    expect(screen.queryByText(fr.moderation.pending(3))).toBeNull()
  })
})

describe('dashboardOrder (spec 54, 5.3)', () => {
  const now = Date.parse('2026-12-23T18:00:00.000Z')
  const draft = (id: string, dates: Partial<EventSummaryDto> = {}) =>
    aSummary({ id, status: 'draft', ...dates })
  const ids = (events: readonly EventSummaryDto[]) =>
    dashboardOrder(events, now).current.map((event) => event.id)

  it('sorts a draft on the evening’s date only: an automatic opening is not one', () => {
    expect(
      ids([
        draft('may', { startsAt: '2027-05-22T12:00:00.000Z' }),
        draft('tomorrow', { scheduledOpenAt: '2026-12-24T16:00:00.000Z' }),
      ]),
    ).toEqual(['may', 'tomorrow'])
  })

  it('puts the drafts whose day is behind after those to come, the latest first, and keeps today', () => {
    expect(
      ids([
        draft('undated'),
        draft('june', { startsAt: '2026-06-01T12:00:00.000Z' }),
        draft('november', { startsAt: '2026-11-01T12:00:00.000Z' }),
        draft('next-week', { startsAt: '2026-12-30T12:00:00.000Z' }),
        draft('today', { startsAt: '2026-12-23T12:00:00.000Z' }),
      ]),
    ).toEqual(['today', 'next-week', 'november', 'june', 'undated'])
  })

  it('shows the latest archived first', () => {
    const over = (id: string, startsAt: string) => aSummary({ id, status: 'archived', startsAt })
    expect(
      dashboardOrder(
        [over('older', '2025-05-01T12:00:00.000Z'), over('newer', '2026-05-01T12:00:00.000Z')],
        now,
      ).archived.map((event) => event.id),
    ).toEqual(['newer', 'older'])
  })
})
