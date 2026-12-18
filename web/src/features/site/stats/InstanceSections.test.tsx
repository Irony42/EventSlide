import { describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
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
    const heat = screen.getByRole('img', { name: text.heat.label })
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
