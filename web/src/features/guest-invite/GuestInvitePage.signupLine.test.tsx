import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { fr } from '../../lib/i18n/fr'
import { aGuestInvitePage, fakeApi, renderWithProviders } from '../../testing/renderWithProviders'
import { aboutApplied, onABoxWith } from '../../testing/signupBox'
import type { GuestInvitePageDto } from '../../lib/api/dto'
import { GuestInvitePage } from './GuestInvitePage'

const TOKEN = '7QX0M4TZ2KD9WB3H'

const renderInvitation = (
  page: Partial<GuestInvitePageDto>,
  mode: 'off' | 'review' | 'open' = 'open',
) => {
  const api = onABoxWith(
    fakeApi({ guestInvitePage: vi.fn(async () => aGuestInvitePage(page)) }),
    mode,
  )
  const view = renderWithProviders(<GuestInvitePage />, {
    api,
    route: `/i/${TOKEN}`,
    path: '/i/:token',
  })
  return { api, unmount: view.unmount }
}

describe('GuestInvitePage, the "Create your wall" line', () => {
  it('carries the invitation’s own sentence (no wall exists yet), towards /signup?from=invitation', async () => {
    renderInvitation({ signupInvite: true })

    expect(await screen.findByText(fr.signupInvite.lineInvitation)).toBeVisible()
    expect(screen.queryByText(fr.signupInvite.line)).toBeNull()
    expect(
      screen.getByRole('link', { name: new RegExp(fr.signupInvite.action) }).getAttribute('href'),
    ).toBe('/signup?from=invitation')
  })

  it('carries it on every state of the party, the evening over included', async () => {
    renderInvitation({ signupInvite: true, state: 'over' })

    expect(await screen.findByText(fr.signupInvite.lineInvitation)).toBeVisible()
  })

  it('carries nothing when the host turned it off, nor on a box with signup off', async () => {
    const off = renderInvitation({ signupInvite: false })
    await screen.findByRole('heading', { level: 1 })
    await aboutApplied(off.api)
    expect(screen.queryByText(fr.signupInvite.lineInvitation)).toBeNull()
    off.unmount()

    const closed = renderInvitation({ signupInvite: true }, 'off')
    await screen.findByRole('heading', { level: 1 })
    await aboutApplied(closed.api)
    expect(screen.queryByText(fr.signupInvite.lineInvitation)).toBeNull()
  })

  it('keeps the line outside the answering form', async () => {
    renderInvitation({ signupInvite: true })

    const line = await screen.findByText(fr.signupInvite.lineInvitation)

    expect(line.closest('form')).toBeNull()
  })
})
