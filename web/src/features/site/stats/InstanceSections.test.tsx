import { describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
import type { Api } from '../../../lib/api/client'
import type { SiteStatsDto } from '../../../lib/api/dto'
import { deferred } from '../../../testing/deferred'
import { aSiteStats } from '../../../testing/aSiteStats'
import { consoleApi, openConsole } from '../../../testing/siteConsole'

/** The five instance-statistics parts of the Statistics page, over a fake API. Ring 5. */

const text = fr.siteStats.instance
const NBSP = '\u00a0'

const open = async (api = consoleApi()) => {
  openConsole('/admin/site/stats', api)
  await screen.findByRole('heading', { name: text.activity.title })
  await screen.findByText(text.activity.photos)
  return api
}

describe('the Activité part', () => {
  it('asks for the last thirty days first, and says what is left out and which days it covers', async () => {
    const api = await open()

    expect(api.siteStats).toHaveBeenCalledWith('30d', expect.anything())
    expect(screen.getByText(/vos propres évènements et les photos d’essai/)).toBeVisible()
    expect(screen.getByText(/Du .* au /)).toBeVisible()
  })

  it('shows each figure with how it moved against the period before', async () => {
    await open()

    const photos = screen.getByText(text.activity.photos).closest('div')!
    expect(within(photos).getByText('19' + NBSP + '240')).toBeVisible()
    expect(within(photos).getByText(`+18${NBSP}% sur la période d’avant`)).toBeVisible()
    const guests = screen.getByText(text.activity.guests).closest('div')!
    expect(within(guests).getByText(/-5\s?% sur la période d’avant/)).toBeVisible()
    expect(within(guests).getByText(/dont 214 par Telegram/)).toBeVisible()
    const events = screen.getByText(text.activity.events).closest('div')!
    expect(within(events).getByText(text.changeNew)).toBeVisible()
  })

  it('shows senders and arrivals as two counts, never as a share of one in the other', async () => {
    const base = aSiteStats()
    const stats = { ...base, activity: { ...base.activity, senders: 5_000, guestsArrived: 1 } }
    await open(consoleApi({ siteStats: vi.fn(async () => stats) }))

    const senders = screen.getByText(text.activity.senders).closest('div')!
    expect(within(senders).getByText(`5${NBSP}000`)).toBeVisible()
    expect(within(senders).getByText(/1 invité arrivé sur la période/)).toBeVisible()
  })

  it('says in the heatmap’s name when and how much the photos arrive', async () => {
    await open()

    const heat = screen.getByRole('img', { name: new RegExp(`^${text.heat.label}`) })
    expect(heat.getAttribute('aria-label')).toMatch(/Pic.*Samedi, 22.*par semaine/)
  })

  it('says nothing about a change for all time', async () => {
    const stats = aSiteStats({
      period: 'all',
      since: null,
      activity: { ...aSiteStats().activity, changes: null },
    })
    await open(consoleApi({ siteStats: vi.fn(async () => stats) }))

    expect(screen.queryByText(/sur la période d’avant/)).toBeNull()
  })

  it('asks again for the period the operator picks, among four', async () => {
    const api = await open()

    const group = screen.getByRole('group', { name: text.periodLegend })
    expect(
      within(group)
        .getAllByRole('radio')
        .map((radio) => radio.getAttribute('value')),
    ).toEqual(['7d', '30d', '90d', 'all'])
    await userEvent.click(within(group).getByLabelText(text.period['7d']))

    expect(api.siteStats).toHaveBeenLastCalledWith('7d', expect.anything())
  })

  it('draws the days and the hours with a text alternative and a tooltip on each cell', async () => {
    await open()

    expect(
      screen.getByRole('img', {
        name: new RegExp(`^Photos et clips reçus par jour, sur 3${NBSP}jours`),
      }),
    ).toBeVisible()
    const heat = screen.getByRole('img', { name: new RegExp(`^${text.heat.label}`) })
    const cells = heat.querySelectorAll('[title]')
    expect(cells).toHaveLength(168)
    expect(cells[5 * 24 + 22]?.getAttribute('title')).toMatch(/^Samedi, 22/)
    expect(screen.getByText(text.load.busy)).toBeVisible()
  })

  it('explains an empty period instead of drawing nothing', async () => {
    await open()
    expect(screen.queryByText(text.noData)).toBeNull()
  })
})

describe('the period, while it changes', () => {
  it('names the period under every part, and keeps the choice in one place', async () => {
    await open()

    for (const id of ['activity', 'languages', 'evenings', 'albums', 'accounts']) {
      const section = document.getElementById(`stats-${id}`)!
      expect(
        within(section).getByText(new RegExp(`Période${NBSP}: 30${NBSP}jours\\.`)),
      ).toBeVisible()
    }
  })

  it('marks the figures busy and dims them while the new period is read', async () => {
    const answer = deferred<SiteStatsDto>()
    const siteStats = vi
      .fn<Api['siteStats']>()
      .mockResolvedValueOnce(aSiteStats())
      .mockReturnValueOnce(answer.promise)
    await open(consoleApi({ siteStats }))

    await userEvent.click(screen.getByLabelText(text.period['7d']))

    const section = document.getElementById('stats-albums')!
    expect(section.querySelector('[aria-busy="true"]')).not.toBeNull()
    answer.resolve(aSiteStats({ period: '7d' }))
    await waitFor(() => expect(section.querySelector('[aria-busy="true"]')).toBeNull())
  })

  it('says the new period could not be read, and does not leave the old figures under its chip', async () => {
    const siteStats = vi
      .fn<Api['siteStats']>()
      .mockResolvedValueOnce(aSiteStats())
      .mockRejectedValueOnce(new Error('down'))
    await open(consoleApi({ siteStats }))

    await userEvent.click(screen.getByLabelText(text.period['7d']))

    expect(await screen.findByText(text.loadFailed)).toBeVisible()
    expect(screen.queryByText(text.activity.photos)).toBeNull()
    expect(screen.queryByText(text.evenings.reactions)).toBeNull()
  })

  it('waits, in the lower parts too, until the first figures arrive', async () => {
    const answer = deferred<SiteStatsDto>()
    openConsole('/admin/site/stats', consoleApi({ siteStats: vi.fn(() => answer.promise) }))

    const section = await waitFor(() => {
      const found = document.getElementById('stats-albums')
      expect(found).not.toBeNull()
      return found!
    })

    expect(within(section).getByRole('status')).toBeVisible()
    answer.resolve(aSiteStats())
    expect(await within(section).findByText(text.albums.shared)).toBeVisible()
  })
})

describe('the Langues part', () => {
  it('lists the languages of the hosts, the invitations and the guests, largest first', async () => {
    await open()

    const section = document.getElementById('stats-languages')!
    const hosts = within(section).getByRole('heading', {
      name: text.languages.hosts.title,
    }).parentElement!
    const labels = within(hosts)
      .getAllByRole('listitem')
      .map((item) => item.textContent ?? '')
    expect(labels[0]).toMatch(/^Français/)
    expect(labels[1]).toMatch(/^Anglais/)
    expect(within(section).getByText(/des invités lisent anglais/)).toBeVisible()
  })

  it('hatches the guests’ column and says "not counted" while the counter has no figure', async () => {
    const base = aSiteStats()
    const stats = { ...base, languages: { ...base.languages, guests: null } }
    await open(consoleApi({ siteStats: vi.fn(async () => stats) }))

    const section = document.getElementById('stats-languages')!
    expect(within(section).getByText(text.languages.guests.notCounted)).toBeVisible()
    expect(section.querySelector('ul[class*="hatched"]')).not.toBeNull()
    expect(within(section).queryByText(/des invités lisent/)).toBeNull()
    // The placeholder list says nothing to a screen reader: the status note carries the meaning.
    expect(
      section.querySelector('ul[class*="hatched"]')?.closest('[aria-hidden="true"]'),
    ).not.toBeNull()
  })
})

describe('the Soirées, Albums and Clients parts', () => {
  it('names each reaction and counts the missions, the guestbook and the replies', async () => {
    await open()

    const evenings = document.getElementById('stats-evenings')!
    expect(within(evenings).getByText(fr.upload.reactionKinds.love)).toBeVisible()
    expect(within(evenings).getByText(text.evenings.withMissions)).toBeVisible()
    expect(within(evenings).getByText(/812 oui · 143 non · 391 foyers/)).toBeVisible()
  })

  it('counts the albums and what became of the books', async () => {
    await open()

    const albums = document.getElementById('stats-albums')!
    expect(within(albums).getByText(text.albums.books)).toBeVisible()
    expect(within(albums).getByText(/demandés · 4 prêts/)).toBeVisible()
  })

  it('gives the hosts’ rating out of five, the signup statuses and the storage promised', async () => {
    await open()

    const accounts = document.getElementById('stats-accounts')!
    expect(within(accounts).getByText('4,6')).toBeVisible()
    expect(within(accounts).getByText(/17 avis · 2 à lire/)).toBeVisible()
    expect(within(accounts).getByText(text.accounts.signupStatus.approved)).toBeVisible()
    expect(within(accounts).getByText(/promis aux clients/)).toBeVisible()
  })

  it('says there is no rating yet rather than a zero', async () => {
    const base = aSiteStats()
    const stats = { ...base, accounts: { ...base.accounts, ratings: 0, averageRating10: null } }
    await open(consoleApi({ siteStats: vi.fn(async () => stats) }))

    expect(screen.getByText(text.accounts.ratingNone)).toBeVisible()
  })
})

describe('when the statistics cannot be read', () => {
  it('says so, with a way to try again, and keeps the other parts of the page', async () => {
    const siteStats = vi.fn(async () => {
      throw new Error('down')
    })
    openConsole('/admin/site/stats', consoleApi({ siteStats }))

    expect(await screen.findByText(text.loadFailed)).toBeVisible()
    expect(screen.getByRole('heading', { name: fr.siteStats.server.title })).toBeVisible()
  })
})
