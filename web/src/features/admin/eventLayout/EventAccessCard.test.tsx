import { describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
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
})
