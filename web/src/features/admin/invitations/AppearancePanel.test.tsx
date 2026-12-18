import { beforeEach, describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
import {
  aGuestInviteHost,
  anEventDto,
  renderWithProviders,
} from '../../../testing/renderWithProviders'
import { AppearancePanel } from './AppearancePanel'
import { useInviteLook } from './useInvitePreferences'

const text = fr.guestInvite.host
const card = fr.guestInvite.card
const SLUG = 'camille-et-sacha'
const KEY = `eventslide.invite.${SLUG}`

function Panel() {
  const look = useInviteLook(SLUG)
  const invite = {
    ...aGuestInviteHost({ enabled: true }),
    url: 'https://photos.example.test/i/7QX0M4TZ2KD9WB3H',
    startsAt: '2027-03-13T19:00:00Z',
    timeZone: 'Europe/Paris',
  }
  return (
    <AppearancePanel
      event={anEventDto({ slug: SLUG, name: 'Camille & Sacha' })}
      invite={invite}
      look={look}
    />
  )
}

const kept = (): Record<string, unknown> =>
  JSON.parse(window.localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>

beforeEach(() => window.localStorage.clear())

describe('AppearancePanel, the stamp of the Ronéo card', () => {
  it('is offered only on the Ronéo card', () => {
    window.localStorage.setItem(KEY, JSON.stringify({ design: 'seyes' }))
    renderWithProviders(<Panel />)
    expect(screen.queryByText(text.stampLegend)).toBeNull()
  })

  it('has « venez » checked by default, writes the host’s other choice, and drops the key for « venez »', async () => {
    window.localStorage.setItem(KEY, JSON.stringify({ design: 'roneo' }))
    renderWithProviders(<Panel />)
    expect(screen.getByText(text.stampLegend)).toBeVisible()
    const venez = screen.getByRole('radio', { name: card.stampVenez })
    const free = screen.getByRole('radio', { name: card.stampFree })
    expect(venez).toBeChecked()
    expect(free).not.toBeChecked()

    await userEvent.click(free)
    expect(free).toBeChecked()
    expect(kept()['stamp']).toBe('gratuit')

    await userEvent.click(venez)
    expect(venez).toBeChecked()
    expect(kept()).not.toHaveProperty('stamp')
  })
})
