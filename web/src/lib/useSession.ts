import { useContext, useEffect, useRef } from 'react'
import { SessionContext, type SessionStore } from './sessionContext'
import type { SessionResponse } from './api/dto'
import { ApiError } from './http'

export interface SessionState {
  /** `null` until the first answer arrives. Absence is not "logged out". */
  readonly session: SessionResponse | null
  readonly loading: boolean
  readonly error: Error | null
  readonly refresh: () => void
}

const useStore = (): SessionStore => {
  const store = useContext(SessionContext)
  if (store === null) {
    throw new Error(
      'useSession must be used inside a <SessionProvider>. HostLayout mounts it; use renderWithProviders in a test.',
    )
  }
  return store
}

/**
 * The current session, from `GET /api/auth/me`, shared by every reader under the provider.
 *
 * The endpoint answers 200 with `{ authenticated: false }` rather than 401, so a first
 * visit is an ordinary answer and not an error. That distinction is the whole point:
 * "not logged in" sends the host to the login page, while "could not ask" must not —
 * a dropped Wi-Fi connection at a venue would otherwise log the host out mid-event.
 *
 * Mounting is what asks: the provider reads nothing until some reader needs the answer, and
 * reads it again if it was forgotten while a reader was still mounted.
 */
export const useSession = (): SessionState => {
  const { data, requested, request, refresh } = useStore()

  useEffect(() => {
    if (!requested) request()
  }, [requested, request])

  return { ...data, refresh }
}

/**
 * Whether the session ended under the page: some request of the signed-in area was answered
 * `401 auth.required`.
 *
 * It is a flag and not a redirect. The page stays as it is, with whatever it holds, and a
 * banner (`SessionExpiredBanner`) tells the host and offers the way back in. A reader that
 * wants to react (a form that should keep its draft, a poll that should stop) reads this.
 * Dropped by itself when the host crosses the border of the signed-in area, which is what
 * signing in again does.
 */
export const useSessionExpired = (): boolean => useStore().expired

/**
 * Reads again what the ended session refused, once the same account is back beside the page: the
 * banner goes, and nothing on screen should still ask the host to sign in. Outside a provider
 * there is no session to lose.
 */
export const useReadAgainOnSignIn = (error: Error | null, readAgain: () => void): void => {
  const expired = useContext(SessionContext)?.expired ?? false
  const wasExpired = useRef(expired)

  useEffect(() => {
    const back = wasExpired.current && !expired
    wasExpired.current = expired
    if (back && error instanceof ApiError && error.code === 'auth.required') readAgain()
  }, [expired, error, readAgain])
}

/**
 * Says the shared answer may be wrong now: somebody signed in or out, or changed what the
 * session must do. Does not subscribe, so a sign-in form that calls it still asks nothing.
 */
export const useForgetSession = (): (() => void) => useStore().forget

/**
 * Changes the shared answer in place, for a fact this page has just told the server (a guided
 * tour seen): every reader sees it at once, nothing is asked again, and nothing reloads.
 */
export const useAmendSession = (): ((
  change: (session: SessionResponse) => SessionResponse,
) => void) => useStore().amend
