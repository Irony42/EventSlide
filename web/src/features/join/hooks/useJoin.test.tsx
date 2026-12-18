import { describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ApiProvider } from '../../../lib/ApiProvider'
import { readGuestSession } from '../../../lib/guestSession'
import { aJoinResponse, fakeApi } from '../../../testing/renderWithProviders'
import { destinationAfterJoin, useJoin } from './useJoin'
import type { ReactNode } from 'react'
import type { Api } from '../../../lib/api/client'
import type { JoinResponse } from '../../../lib/api/dto'
import { LocaleProvider } from '../../../lib/i18n/LocaleProvider'
import { deferred } from '../../../testing/deferred'

/**
 * Resolving a join code, as state.
 *
 * `JoinPage.test.tsx` covers the screen a guest sees. What is left here happens while a
 * guest is doing something a phone makes easy and a desktop does not — pressing twice,
 * and walking away from a page mid-request on venue Wi-Fi.
 */

const mount = (api: Api) => {
  const wrapper = ({ children }: { readonly children: ReactNode }) => (
    <MemoryRouter initialEntries={['/join/H7K2QM']}>
      <ApiProvider api={api}>{children}</ApiProvider>
    </MemoryRouter>
  )
  return renderHook(() => useJoin(), { wrapper })
}

describe('useJoin', () => {
  it('tells the box the language on the screen, for its count of arrivals (spec 44)', async () => {
    const api = fakeApi({ join: vi.fn(async () => aJoinResponse()) })
    const wrapper = ({ children }: { readonly children: ReactNode }) => (
      <MemoryRouter initialEntries={['/join/H7K2QM']}>
        <LocaleProvider initialLocale="pt">
          <ApiProvider api={api}>{children}</ApiProvider>
        </LocaleProvider>
      </MemoryRouter>
    )
    const { result } = renderHook(() => useJoin(), { wrapper })

    act(() => result.current.join({ code: 'H7K2QM', displayName: null, advance: false }))

    await waitFor(() => expect(api.join).toHaveBeenCalledWith('H7K2QM', null, undefined, 'pt'))
  })

  it('creates one guest when a thumb presses “Rejoindre” twice', async () => {
    // Two guests for one person is not a cosmetic problem: the second device cookie
    // replaces the first, and the photos already sent under it stop being theirs to
    // delete.
    const pending = deferred<JoinResponse>()
    const api = fakeApi({ join: vi.fn(() => pending.promise) })
    const { result } = mount(api)

    act(() => result.current.join({ code: 'H7K2QM', displayName: null, advance: false }))
    act(() => result.current.join({ code: 'H7K2QM', displayName: null, advance: false }))

    expect(api.join).toHaveBeenCalledTimes(1)
    await act(async () => {
      pending.resolve(aJoinResponse())
      await pending.promise
    })
  })

  it('replays a name submitted while the automatic join is still in flight', async () => {
    // Never a silent anonymous join: the press used to be swallowed by the double-tap guard.
    const first = deferred<JoinResponse>()
    const api = fakeApi({
      join: vi
        .fn<Api['join']>()
        .mockImplementationOnce(() => first.promise)
        .mockImplementation(async () => aJoinResponse({ displayName: 'Léa' })),
    })
    const { result } = mount(api)

    act(() => result.current.join({ code: 'H7K2QM', displayName: null, advance: false }))
    act(() => result.current.join({ code: 'H7K2QM', displayName: 'Léa', advance: true }))
    expect(api.join).toHaveBeenCalledTimes(1)

    await act(async () => {
      first.resolve(aJoinResponse())
      await first.promise
    })

    await waitFor(() => expect(api.join).toHaveBeenCalledTimes(2))
    expect(api.join).toHaveBeenLastCalledWith('H7K2QM', 'Léa', undefined, 'fr')
  })

  it('does not replay a repeat of the request already in flight', async () => {
    const first = deferred<JoinResponse>()
    const api = fakeApi({ join: vi.fn(() => first.promise) })
    const { result } = mount(api)

    act(() => result.current.join({ code: 'H7K2QM', displayName: 'Léa', advance: false }))
    act(() => result.current.join({ code: 'H7K2QM', displayName: 'Léa', advance: false }))
    await act(async () => {
      first.resolve(aJoinResponse())
      await first.promise
    })

    expect(api.join).toHaveBeenCalledTimes(1)
  })

  it('accepts a second attempt once the first has answered', async () => {
    // The guard is a lock on one request, not on the screen: a guest who adds their
    // name after the code resolved is a second, legitimate call.
    const api = fakeApi()
    const { result } = mount(api)

    act(() => result.current.join({ code: 'H7K2QM', displayName: null, advance: false }))
    await waitFor(() => expect(result.current.phase).toBe('resolved'))
    act(() => result.current.join({ code: 'H7K2QM', displayName: 'Léa', advance: false }))

    expect(api.join).toHaveBeenCalledTimes(2)
  })

  it('remembers the event even when the guest has already left the join screen', async () => {
    // The upload screen cannot refetch the event — there is no public read by slug, by
    // design — so it depends entirely on this. Written before the liveness check for
    // exactly that reason: a guest whose phone finished loading the next screen first
    // would otherwise arrive there with nothing.
    const pending = deferred<JoinResponse>()
    const api = fakeApi({ join: vi.fn(() => pending.promise) })
    const { result, unmount } = mount(api)
    act(() => result.current.join({ code: 'H7K2QM', displayName: 'Léa', advance: true }))

    unmount()
    await act(async () => {
      pending.resolve(aJoinResponse({ displayName: 'Léa' }))
      await pending.promise
    })

    expect(readGuestSession('camille-et-sacha')).toEqual({
      event: aJoinResponse().event,
      displayName: 'Léa',
      // The notice rides along, so the upload screen knows before its first frame
      // whether to show the picker or the notice (roadmap 5.1).
      privacyNotice: aJoinResponse().privacyNotice,
    })
  })
})

describe('destinationAfterJoin (A2)', () => {
  it('returns a guest who came from the feed to the feed of the event they joined', () => {
    expect(destinationAfterJoin('gala', '/e/gala/photos')).toBe('/e/gala/photos')
  })

  it('sends everybody else to the upload screen', () => {
    expect(destinationAfterJoin('gala', undefined)).toBe('/e/gala/upload')
    expect(destinationAfterJoin('gala', '/e/gala/upload')).toBe('/e/gala/upload')
  })

  it('never follows the address of another event than the one the code opened', () => {
    // A forwarded link to one evening, then the code of another.
    expect(destinationAfterJoin('gala', '/e/mariage/photos')).toBe('/e/gala/upload')
  })

  it('never turns an arbitrary `from` into a redirect', () => {
    expect(destinationAfterJoin('gala', 'https://elsewhere.example/e/gala/photos')).toBe(
      '/e/gala/upload',
    )
    expect(destinationAfterJoin('gala', '/admin')).toBe('/e/gala/upload')
  })
})
