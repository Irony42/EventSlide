import { describe, onTestFinished, expect, it, vi } from 'vitest'
import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes, useLocation } from 'react-router-dom'
import { announceSessionExpired } from '../lib/sessionExpiry'
import { fr } from '../lib/i18n/fr'
import { ApiError } from '../lib/http'
import { rememberGuestSession } from '../lib/guestSession'
import {
  anEventDto,
  aPublicEvent,
  aSessionUser,
  eventSettings,
  fakeApi,
  renderWithProviders,
} from '../testing/renderWithProviders'
import { AppRoutes } from './router'
import { SessionExpiredBanner } from './SessionExpiredBanner'
import type { SessionResponse } from '../lib/api/dto'

/**
 * Navigation pass, batch B: the foundations every other batch stands on, through the real route
 * table. The error screens' own behaviour is in `ErrorBoundary.test.tsx` and
 * `routerChunkFailure.test.tsx`; the transport's half of the expired session is in `http.test.ts`.
 */

const signedIn = (): SessionResponse => ({ authenticated: true, user: aSessionUser() })
const NOBODY: SessionResponse = { authenticated: false }

const asHost = (route: string) => {
  const api = fakeApi({ session: vi.fn(async () => signedIn()) })
  return renderWithProviders(<AppRoutes />, { api, route })
}

const asVisitor = (route: string) => renderWithProviders(<AppRoutes />, { route })

describe('the 404 a signed-in host sees (H4)', () => {
  it('offers the host their own home, not the guest screen', async () => {
    asHost('/admin/evenements')

    expect(await screen.findByRole('link', { name: fr.shell.hostHome })).toHaveAttribute(
      'href',
      '/admin',
    )
    expect(screen.queryByRole('link', { name: fr.shell.notFoundHome })).toBeNull()
  })

  it('offers it on an address outside /admin as well, where the host mistyped the domain path', async () => {
    asHost('/tableau-de-bord')

    expect(await screen.findByRole('link', { name: fr.shell.hostHome })).toBeVisible()
  })

  it('offers the guest start to somebody who is not signed in', async () => {
    asVisitor('/admin/evenements')

    expect(await screen.findByRole('link', { name: fr.shell.notFoundHome })).toHaveAttribute(
      'href',
      '/',
    )
    expect(screen.queryByRole('link', { name: fr.shell.hostHome })).toBeNull()
  })

  it('asks the server nothing on the guest layout’s own dead ends', async () => {
    const { api } = asVisitor('/join/ABC123/de/trop')

    expect(await screen.findByRole('link', { name: fr.shell.notFoundHome })).toBeVisible()
    expect(api.session).not.toHaveBeenCalled()
  })
})

describe('/admin/events (H18)', () => {
  it('is the dashboard for a signed-in host, not a 404', async () => {
    asHost('/admin/events')

    expect(await screen.findByRole('heading', { name: fr.admin.events })).toBeVisible()
    expect(screen.queryByRole('heading', { name: fr.shell.notFoundTitle })).toBeNull()
  })

  it('goes through the sign-in for somebody who is not', async () => {
    asVisitor('/admin/events')

    expect(await screen.findByRole('heading', { name: fr.auth.title })).toBeVisible()
  })
})

describe('/e/:slug with nothing after it (A8)', () => {
  it('opens the upload page of the event instead of a 404', async () => {
    rememberGuestSession({ event: aPublicEvent(), displayName: null, privacyNotice: null })

    asVisitor('/e/camille-et-sacha')

    expect(await screen.findByRole('heading', { name: 'Camille & Sacha' })).toBeVisible()
    expect(screen.queryByRole('heading', { name: fr.shell.notFoundTitle })).toBeNull()
  })

  it('still answers a longer unknown path with the 404', async () => {
    asVisitor('/e/camille-et-sacha/album')

    expect(await screen.findByRole('heading', { name: fr.shell.notFoundTitle })).toBeVisible()
  })
})

describe('an expired session (H2)', () => {
  it('shows a banner over the page, which stays', async () => {
    asHost('/admin')
    expect(await screen.findByRole('heading', { name: fr.admin.events })).toBeVisible()

    act(() => announceSessionExpired())

    expect(await screen.findByRole('alert')).toHaveTextContent(fr.shell.sessionExpired)
    expect(screen.getByRole('heading', { name: fr.admin.events })).toBeVisible()
  })

  it('does not drop the host back to the sign-in form by itself', async () => {
    const { api } = asHost('/admin')
    await screen.findByRole('heading', { name: fr.admin.events })
    const asked = vi.mocked(api.session).mock.calls.length

    act(() => announceSessionExpired())

    await screen.findByRole('alert')
    expect(screen.queryByRole('heading', { name: fr.auth.title })).toBeNull()
    // The answer already held is not thrown away and asked for again: that is what would redirect.
    expect(vi.mocked(api.session).mock.calls.length).toBe(asked)
  })

  it('is the notice and its link and nothing else: no stray text around them', async () => {
    asHost('/admin')
    await screen.findByRole('heading', { name: fr.admin.events })

    act(() => announceSessionExpired())

    const alert = await screen.findByRole('alert')
    expect(alert.parentElement?.textContent).toBe(
      `${fr.shell.sessionExpired} ${fr.shell.sessionExpiredAction}. ${fr.shell.sessionExpiredKeeps}`,
    )
  })

  it('says nothing on the sign-in page, where there is no session to have lost', async () => {
    asVisitor('/login')
    await screen.findByRole('heading', { name: fr.auth.title })

    act(() => announceSessionExpired())

    expect(screen.queryByText(fr.shell.sessionExpired)).toBeNull()
  })

  /** Coming back to this tab, as after signing in in the other one. */
  const comeBack = async () => {
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
    })
  }

  /** The new event's form with a name typed, then the session found over. */
  const typedThenExpired = async () => {
    let answer: SessionResponse = signedIn()
    const api = fakeApi({ session: vi.fn(async () => answer) })
    renderWithProviders(<AppRoutes />, { api, route: '/admin/events/new' })
    await userEvent.type(await screen.findByLabelText(fr.admin.eventName), 'Les 30 ans de Zoé')
    answer = NOBODY
    act(() => announceSessionExpired())
    await screen.findByRole('alert')
    return {
      signInElsewhere: (next: SessionResponse) => {
        answer = next
      },
    }
  }

  it('signs in in a new tab, so that what was typed stays on the page', async () => {
    await typedThenExpired()

    const link = screen.getByRole('link', { name: fr.shell.sessionExpiredAction })
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('href', '/login')
  })

  it('drops the banner and keeps what was typed once the same account is back', async () => {
    const { signInElsewhere } = await typedThenExpired()
    signInElsewhere(signedIn())

    await comeBack()

    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByLabelText(fr.admin.eventName)).toHaveValue('Les 30 ans de Zoé')
  })

  it('keeps the banner while nobody has signed in again', async () => {
    await typedThenExpired()

    await comeBack()

    expect(screen.getByRole('alert')).toHaveTextContent(fr.shell.sessionExpired)
    expect(screen.getByLabelText(fr.admin.eventName)).toHaveValue('Les 30 ans de Zoé')
  })

  it('never shows what was typed to another account', async () => {
    const { signInElsewhere } = await typedThenExpired()
    signInElsewhere({ authenticated: true, user: aSessionUser({ userId: 'somebody-else' }) })

    await comeBack()

    expect(await screen.findByLabelText(fr.admin.eventName)).toHaveValue('')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it.each([
    ['photo', ''],
    ['message', '?vue=messages'],
  ])('reads the %s queue again once the same account is back', async (_queue, search) => {
    let over = false
    const answer = <T,>(value: T): T => {
      if (over) throw new ApiError(401, 'auth.required')
      return value
    }
    const api = fakeApi({
      session: vi.fn(async () => signedIn()),
      getEvent: vi.fn(async () =>
        anEventDto({ status: 'live', settings: eventSettings({ allowGuestbook: true }) }),
      ),
      moderationQueue: vi.fn(async () => answer({ items: [], pendingCount: 0, nextCursor: null })),
      guestbookQueue: vi.fn(async () =>
        answer({
          items: [],
          pendingCount: 0,
          voiceProcessing: 0,
          voiceSealed: false,
          voiceOpensAtMs: null,
          serverNowMs: Date.now(),
        }),
      ),
    })
    renderWithProviders(<AppRoutes />, {
      api,
      route: `/admin/events/camille-et-sacha/moderation${search}`,
    })
    const all = await screen.findByRole('button', { name: fr.moderation.filterAll })
    over = true
    await userEvent.click(all)
    expect(await screen.findByRole('button', { name: fr.app.retry })).toBeVisible()
    act(() => announceSessionExpired())
    await screen.findByText(fr.shell.sessionExpired, { exact: false })
    over = false

    await comeBack()

    expect(screen.queryByRole('button', { name: fr.app.retry })).toBeNull()
  })

  it('takes the installed app to sign in and back to the page, in the one window it has', async () => {
    // An installed app's second window does not always share the session (iOS).
    Object.defineProperty(navigator, 'standalone', { value: true, configurable: true })
    onTestFinished(() => void Reflect.deleteProperty(navigator, 'standalone'))
    // The session really is over by the time the sign-in page asks (it asks, to send on somebody
    // who is still in), and is a good one again once the form has been sent.
    let valid = true
    const api = fakeApi({
      session: vi.fn(async (): Promise<SessionResponse> => (valid ? signedIn() : NOBODY)),
      login: vi.fn(async () => {
        valid = true
        return aSessionUser()
      }),
    })
    renderWithProviders(<AppRoutes />, { api, route: '/admin/events/new' })
    await screen.findByRole('heading', { name: fr.admin.newEvent })
    valid = false
    act(() => announceSessionExpired())

    await userEvent.click(await screen.findByRole('link', { name: fr.shell.sessionExpiredAction }))
    await userEvent.type(await screen.findByLabelText(fr.auth.email), 'organisation@example.com')
    await userEvent.type(screen.getByLabelText(fr.auth.password), 'un-mot-de-passe-long')
    await userEvent.click(screen.getByRole('button', { name: fr.auth.submit }))

    expect(await screen.findByRole('heading', { name: fr.admin.newEvent })).toBeVisible()
    expect(screen.queryByText(fr.shell.sessionExpired)).toBeNull()
  })
})

describe('the sign-in link of the expired-session banner', () => {
  /** Shows what `LoginPage` would be handed, which is the whole contract with batch D. */
  const Arrival = () => <p data-testid="arrival">{JSON.stringify(useLocation().state)}</p>

  it('carries the path and the query of the page, in the `from` the sign-in already reads', async () => {
    // In this window, that is in the installed app.
    Object.defineProperty(navigator, 'standalone', { value: true, configurable: true })
    onTestFinished(() => void Reflect.deleteProperty(navigator, 'standalone'))
    renderWithProviders(
      <Routes>
        <Route path="/login" element={<Arrival />} />
        <Route path="*" element={<SessionExpiredBanner />} />
      </Routes>,
      { route: '/admin/site/audit?client=c-1&page=2' },
    )
    act(() => announceSessionExpired())

    await userEvent.click(await screen.findByRole('link', { name: fr.shell.sessionExpiredAction }))

    expect(await screen.findByTestId('arrival')).toHaveTextContent(
      JSON.stringify({ from: '/admin/site/audit?client=c-1&page=2' }),
    )
  })
})
