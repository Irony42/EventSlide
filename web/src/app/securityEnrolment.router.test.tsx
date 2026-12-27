import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { SessionResponse } from '../lib/api/dto'
import { fr } from '../lib/i18n/fr'
import { aSessionUser, fakeApi, renderWithProviders } from '../testing/renderWithProviders'
import { AppRoutes } from './router'

/**
 * Enrolling a second factor **under the real gates** (router, shared session, `RequireAuth`,
 * the must-change-password gate). The page's own tests cannot see a gate that takes the page off
 * the screen while the session is read again, and the recovery codes live only in that page.
 */

const CODE = 'K7QM-2XTR-9PHD-4VNB'

const operator = () => {
  let enrolled = false
  return fakeApi({
    session: vi.fn(async (): Promise<SessionResponse> => ({
      authenticated: true,
      user: aSessionUser({
        canOperateSite: true,
        secondFactor: { available: true, enrolled, verified: enrolled, required: true },
      }),
    })),
    confirmSecondFactor: vi.fn(async () => {
      enrolled = true
      return { recoveryCodes: [CODE] }
    }),
  })
}

const enrol = async () => {
  await userEvent.type(await screen.findByLabelText(fr.auth.password), 'un-mot-de-passe-long')
  await userEvent.click(screen.getByRole('button', { name: fr.auth.setupStart }))
  await userEvent.type(await screen.findByLabelText(fr.auth.secondFactorCode), '123456')
  await userEvent.click(screen.getByRole('button', { name: fr.auth.setupConfirm }))
}

/** Lets a session read that the confirmation may have started come back, and the gates redraw. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 50))

describe('/admin/security under the real gates', () => {
  it('keeps the recovery codes on screen until the person says they noted them', async () => {
    const api = operator()
    renderWithProviders(<AppRoutes />, { api, route: '/admin/security', session: false })
    await enrol()

    await waitFor(() => expect(api.confirmSecondFactor).toHaveBeenCalled())
    await settle()

    const region = screen.getByRole('region', { name: fr.auth.recoveryCodesTitle })
    expect(within(region).getByText(CODE)).toBeVisible()

    await userEvent.click(screen.getByRole('button', { name: fr.auth.recoveryCodesSaved }))

    expect(screen.queryByText(CODE)).toBeNull()
    expect(await screen.findByText(fr.auth.securityEnabled, { exact: false })).toBeVisible()
  })
})
