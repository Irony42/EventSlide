import { describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError } from '../../lib/http'
import { fr } from '../../lib/i18n/fr'
import { anAnnouncement, fakeApi, renderWithProviders } from '../../testing/renderWithProviders'
import { AnnouncementsPanel } from './AnnouncementsPanel'

const SLUG = 'camille-et-sacha'

describe('AnnouncementsPanel', () => {
  it('on an archived event, shows the list with every control off and says why', async () => {
    const past = anAnnouncement({ text: 'Le gâteau arrive' })
    renderWithProviders(
      <AnnouncementsPanel slug={SLUG} closedBy="archived" live={false} opensAt={null} />,
      {
        api: fakeApi({
          listAnnouncements: vi.fn(async () => ({
            announcements: [past],
            serverNowMs: Date.now(),
          })),
        }),
      },
    )
    const row = await screen.findByRole('group', { name: past.text })

    expect(screen.getByText(fr.errors['event.immutable'])).toBeVisible()
    expect(screen.queryByText(fr.announcement.notLive)).toBeNull()
    // The time field's hint names a button nobody may press here.
    expect(screen.queryByText(fr.announcement.timeHint)).toBeNull()
    expect(screen.getByLabelText(fr.announcement.text)).toBeDisabled()
    for (const button of screen.getAllByRole('button')) expect(button).toBeDisabled()
    expect(within(row).getAllByRole('button').length).toBeGreaterThan(0)
  })

  it('is a card named "Annonces", with the form in it', async () => {
    renderWithProviders(<AnnouncementsPanel slug={SLUG} closedBy={null} live opensAt={null} />, {
      api: fakeApi(),
    })

    expect(await screen.findByRole('heading', { name: fr.announcement.title })).toBeVisible()
    expect(await screen.findByLabelText(fr.announcement.text)).toBeVisible()
    expect(screen.getByRole('button', { name: fr.announcement.schedule })).toBeVisible()
  })

  it('says the server refusal as a toast', async () => {
    const createAnnouncement = vi.fn(async () => {
      throw new ApiError(409, 'announcement.showing')
    })
    renderWithProviders(<AnnouncementsPanel slug={SLUG} closedBy={null} live opensAt={null} />, {
      api: fakeApi({ createAnnouncement }),
    })
    const user = userEvent.setup()

    await user.type(await screen.findByLabelText(fr.announcement.text), 'Le gâteau arrive')
    await user.click(screen.getByRole('button', { name: fr.announcement.launchNow }))

    expect(await screen.findByText(fr.errors['announcement.showing'])).toBeVisible()
  })

  it('says an event that is not open yet will not show it', async () => {
    const opensAt = new Date(2026, 5, 25, 18, 0).toISOString()
    renderWithProviders(
      <AnnouncementsPanel slug={SLUG} closedBy={null} live={false} opensAt={opensAt} />,
      {
        api: fakeApi(),
      },
    )

    // A draft may be prepared, and the panel says the wall shows nothing before the doors open.
    expect(await screen.findByText(fr.announcement.notLive)).toBeVisible()
  })
})
