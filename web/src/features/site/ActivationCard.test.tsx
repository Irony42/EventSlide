import { describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../lib/i18n/fr'
import { ApiError } from '../../lib/http'
import type { Api } from '../../lib/api/client'
import type { SiteActivationDto, ActivationPeriod } from '../../lib/api/dto'
import { consoleApi, openConsole } from '../../testing/siteConsole'

/**
 * The activation card at the top of the console's front page: the funnel as counts and shares, a
 * period to choose, and the four states a read owes. Ring 5 over a fake `Api`.
 */

const funnel = (period: ActivationPeriod = '30d'): SiteActivationDto => ({
  period,
  since: null,
  asOf: '2026-12-05T12:00:00.000Z',
  finishedMinPhotos: 10,
  accounts: { created: 8, withEvent: 4 },
  events: { created: 4, withGuestPhoto: 2, finished: 1, shared: 0 },
})

const card = async () => {
  const heading = await screen.findByRole('heading', { name: fr.site.activation.title })
  const section = heading.closest('section')
  if (section === null) throw new Error('the card is not a section')
  // The figures arrive after the card does.
  await within(section).findByRole('table', { name: fr.site.activation.accountsHeading })
  return within(section)
}

describe('the console’s activation card', () => {
  it('shows each step with its count and its share of the first line of its own table', async () => {
    openConsole('/admin/site/stats', consoleApi({ siteActivation: vi.fn(async (p) => funnel(p)) }))

    const within_ = await card()
    const accounts = within_.getByRole('table', { name: fr.site.activation.accountsHeading })
    expect(
      within(accounts).getByRole('row', { name: new RegExp(fr.site.activation.accountsWithEvent) }),
    ).toHaveTextContent(/4.*50/)
    const events = within_.getByRole('table', { name: fr.site.activation.eventsHeading })
    expect(
      within(events).getByRole('row', { name: new RegExp(fr.site.activation.eventsFinished(10)) }),
    ).toHaveTextContent(/1.*25/)
  })

  it('asks for the last thirty days first and reads again for the period the operator picks on the page', async () => {
    const siteActivation = vi.fn<Api['siteActivation']>(async (p) => funnel(p))
    const api = consoleApi({ siteActivation })
    openConsole('/admin/site/stats', api)
    await card()
    // The page has one choice of period for every part: the card has no chips of its own.
    expect(screen.getAllByRole('radio', { name: fr.siteStats.instance.period.all })).toHaveLength(1)

    await userEvent.click(screen.getByRole('radio', { name: fr.siteStats.instance.period.all }))

    expect(siteActivation.mock.calls.map(([period]) => period)).toEqual(['30d', 'all'])
    expect(vi.mocked(api.siteStats).mock.calls.map(([period]) => period)).toEqual(['30d', 'all'])
  })

  it('shows no share when nothing was created, rather than a division by zero', async () => {
    const empty: SiteActivationDto = {
      ...funnel(),
      accounts: { created: 0, withEvent: 0 },
      events: { created: 0, withGuestPhoto: 0, finished: 0, shared: 0 },
    }
    openConsole('/admin/site/stats', consoleApi({ siteActivation: vi.fn(async () => empty) }))

    const within_ = await card()

    expect(within_.queryByText(/NaN|Infinity/)).toBeNull()
    expect(within_.getAllByText('–')).toHaveLength(6)
  })

  it('says it could not read the figures, with a retry that reads them again', async () => {
    const siteActivation = vi
      .fn<Api['siteActivation']>()
      .mockRejectedValueOnce(new ApiError(500, 'server.unexpected'))
      .mockResolvedValue(funnel())
    openConsole('/admin/site/stats', consoleApi({ siteActivation }))

    await userEvent.click(await screen.findByRole('button', { name: fr.app.retry }))

    expect(
      await screen.findByRole('table', { name: fr.site.activation.accountsHeading }),
    ).toBeVisible()
    expect(siteActivation).toHaveBeenCalledTimes(2)
  })
})
