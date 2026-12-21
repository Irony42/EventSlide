import { describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { EventAccessCard } from './EventAccessCard'
import { fr } from '../../../lib/i18n/fr'
import { formatDateTime } from '../../../lib/format'
import { anEventDto, renderWithProviders } from '../../../testing/renderWithProviders'
import type { EventDto } from '../../../lib/api/dto'

/**
 * Revue UX 07/12, G8a: a draft's link and QR code lead a guest to "no open evening", so the card
 * that puts them forward says so, and says when the doors open when the host scheduled it.
 */
const renderCard = (overrides: Partial<EventDto>) =>
  renderWithProviders(<EventAccessCard event={anEventDto(overrides)} onChanged={() => undefined} />)

describe('EventAccessCard', () => {
  it('warns that a draft’s link only works once the evening is open', () => {
    renderCard({ status: 'draft', scheduledOpenAt: null })

    expect(screen.getByText(fr.admin.qrDraftNotice)).toBeVisible()
  })

  it('gives the scheduled opening when the host set one', () => {
    const opensAt = '2026-12-21T15:00:00.000Z'
    renderCard({ status: 'draft', scheduledOpenAt: opensAt })

    const when = formatDateTime(opensAt, 'fr')
    expect(when).not.toBeNull()
    expect(screen.getByText(fr.admin.qrDraftNoticeOn(when ?? ''))).toBeVisible()
    expect(screen.queryByText(fr.admin.qrDraftNotice)).not.toBeInTheDocument()
  })

  it('says nothing of the kind once the evening is open', () => {
    renderCard({ status: 'live', scheduledOpenAt: null })

    expect(screen.queryByText(fr.admin.qrDraftNotice)).not.toBeInTheDocument()
  })

  describe('« Pour un site ou un faire-part » (spec 51)', () => {
    it.each(['draft', 'live'] as const)('is offered on a %s evening', (status) => {
      renderCard({ status })

      expect(screen.getByRole('button', { name: fr.admin.siteSnippet.button })).toBeVisible()
    })

    it.each(['closed', 'archived'] as const)(
      'is not offered once the evening is %s: the link leads nowhere',
      (status) => {
        renderCard({ status })

        expect(screen.queryByRole('button', { name: fr.admin.siteSnippet.button })).toBeNull()
      },
    )

    it('is offered to a moderator too: the link is no secret', () => {
      renderCard({ status: 'live', role: 'moderator' })

      expect(screen.getByRole('button', { name: fr.admin.siteSnippet.button })).toBeVisible()
    })

    it('writes the snippet in the evening’s language, not the console’s', async () => {
      const base = anEventDto()
      renderCard({ status: 'live', settings: { ...base.settings, wallLanguage: 'en' } })

      await userEvent.click(screen.getByRole('button', { name: fr.admin.siteSnippet.button }))

      expect(
        screen.getByLabelText<HTMLTextAreaElement>(fr.admin.siteSnippet.textLabel).value,
      ).toContain('On the day, share your photos with us:')
    })
  })
})
