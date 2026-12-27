import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AppRoutes } from './router'
import { fr } from '../lib/i18n/fr'
import { ApiError } from '../lib/http'
import { aSessionUser, fakeApi, renderWithProviders } from '../testing/renderWithProviders'
import type { SessionResponse } from '../lib/api/dto'

/**
 * One code, two readers. `404 event.notFound` is said to a guest who typed a code and to a host
 * whose event is gone or whose access was withdrawn: each gets their own sentence.
 */
const notFound = async () => {
  throw new ApiError(404, 'event.notFound')
}

describe('the words of a missing event', () => {
  it('speaks to a host of access, never of a code they did not type', async () => {
    const api = fakeApi({
      session: vi.fn(async (): Promise<SessionResponse> => ({
        authenticated: true,
        user: aSessionUser(),
      })),
      getEvent: vi.fn(notFound),
    })

    renderWithProviders(<AppRoutes />, { api, route: '/admin/events/nope' })

    expect(await screen.findByText(fr.consoleErrors['event.notFound'])).toBeVisible()
    expect(screen.queryByText(fr.errors['event.notFound'])).toBeNull()
  })

  it('keeps the guest’s sentence for a guest', async () => {
    const api = fakeApi({ join: vi.fn(notFound) })

    renderWithProviders(<AppRoutes />, { api, route: '/join/H7K2QM' })

    const go = screen.queryByRole('button', { name: fr.join.submit })
    if (go !== null) await userEvent.click(go)
    expect(await screen.findByText(fr.errors['event.notFound'])).toBeVisible()
    expect(screen.queryByText(fr.consoleErrors['event.notFound'])).toBeNull()
  })
})
