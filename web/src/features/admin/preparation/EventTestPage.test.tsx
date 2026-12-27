import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError, RETRY_AFTER_DETAIL } from '../../../lib/http'
import { Outlet, Route, Routes } from 'react-router-dom'
import { EventTestPage } from './EventTestPage'
import type { Api } from '../../../lib/api/client'
import type { EventDto, PreparationDto, TestState } from '../../../lib/api/dto'
import { fr } from '../../../lib/i18n/fr'
import {
  aModerationPhoto,
  aPreparation,
  anEventDto,
  fakeApi,
  renderWithProviders,
} from '../../../testing/renderWithProviders'

/**
 * "Tester mon événement" (spec 38): the four steps, drawn from what the server says and from nothing else.
 * The state of the rehearsal lives in a variable here, exactly as it lives on the server, and a read is
 * provoked the way a host's return to the tab provokes one.
 */

const WALL_DONE = {
  key: 'rehearsal',
  group: 'dayOf',
  state: 'todo',
  doneAt: null,
  optional: false,
  wallSeenAt: '2026-12-02T17:40:00.000Z',
} as const
const WALL_TODO = {
  key: 'rehearsal',
  group: 'dayOf',
  state: 'todo',
  doneAt: null,
  optional: false,
  wallSeenAt: null,
} as const

interface Scene {
  readonly api: Api
  readonly set: (state: TestState, wallSeen?: boolean) => Promise<void>
}

const scene = (
  event: Partial<EventDto> = { status: 'draft' },
  overrides: Partial<Api> = {},
  initial: TestState = 'none',
): Scene => {
  let state: TestState = initial
  let wallSeen = true
  const prep = (): PreparationDto =>
    aPreparation({
      items: [wallSeen ? WALL_DONE : WALL_TODO],
      test: { state, expiresAt: state === 'none' ? null : '2026-12-02T17:20:00.000Z' },
    })
  const api = fakeApi({
    preparation: vi.fn(async () => prep()),
    startTestSession: vi.fn(async () => {
      state = 'waiting'
      return {
        link: 'http://localhost:4300/join/H7K2QM?test=the-key',
        token: 'the-key',
        expiresAt: '2026-12-02T17:20:00.000Z',
      }
    }),
    endTestSession: vi.fn(async () => {
      state = 'none'
    }),
    moderationQueue: vi.fn(async () => ({
      items: [aModerationPhoto({ id: 'test-photo', isTest: true })],
      pendingCount: 0,
      nextCursor: null,
    })),
    ...overrides,
  })
  const dto = anEventDto(event)
  renderWithProviders(
    <Routes>
      <Route element={<Outlet context={{ event: dto }} />}>
        <Route path="/admin/events/:slug/test" element={<EventTestPage />} />
      </Route>
    </Routes>,
    { api, route: `/admin/events/${dto.slug}/test` },
  )
  return {
    api,
    set: async (next, seen = true) => {
      state = next
      wallSeen = seen
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'))
      })
    },
  }
}

const step = (n: number): HTMLElement => {
  const found = document.querySelector<HTMLElement>(`li[data-step="${n}"]`)
  if (found === null) throw new Error(`no step ${n}`)
  return found
}

const withModeration = (
  status: 'draft' | 'live',
  moderation: 'auto' | 'manual',
): Partial<EventDto> => {
  const base = anEventDto({ status })
  return { status, settings: { ...base.settings, moderation } }
}

/** French typography puts a no-break space before a colon; a text matcher compares plain spaces. */
const plain = (text: string): string => text.replaceAll(String.fromCharCode(160), ' ')

afterEach(() => vi.unstubAllGlobals())

describe('EventTestPage', () => {
  it('is the owner’s alone: a moderator is told so, and nothing is asked of the server', async () => {
    const { api } = scene({ status: 'draft', role: 'moderator' })

    expect(await screen.findByText(fr.preparation.test.moderatorOnly)).toBeVisible()
    expect(api.preparation).not.toHaveBeenCalled()
  })

  it.each(['closed', 'archived'] as const)(
    'says a %s event cannot be rehearsed',
    async (status) => {
      const { api } = scene({ status })

      expect(await screen.findByText(fr.preparation.test.unavailable)).toBeVisible()
      expect(api.preparation).not.toHaveBeenCalled()
    },
  )

  it('asks to start the test before it offers the wall: a draft’s wall exists only during one', async () => {
    const { api } = scene()

    expect((await screen.findByText(plain(fr.preparation.test.wallNeedsTest))).textContent).toBe(
      fr.preparation.test.wallNeedsTest,
    )
    expect(
      screen.queryByRole('link', { name: new RegExp(fr.preparation.test.wallOpen) }),
    ).toBeNull()

    await userEvent.click(within(step(1)).getByRole('button', { name: fr.preparation.test.start }))

    expect(api.startTestSession).toHaveBeenCalledWith('camille-et-sacha')
  })

  it('shows the QR code, the link and the wall once started, with what will happen to the photograph', async () => {
    scene()
    await userEvent.click(await screen.findByRole('button', { name: fr.preparation.test.start }))

    expect(await screen.findByRole('img', { name: fr.preparation.test.qrLabel })).toBeVisible()
    const wall = screen.getByRole('link', { name: new RegExp(fr.preparation.test.wallOpen) })
    expect(wall).toHaveAttribute('href', `${window.location.origin}/e/camille-et-sacha/display`)
    expect(wall).toHaveAttribute('target', '_blank')
    expect(screen.getByText(fr.preparation.test.erasedNotice)).toBeVisible()
    expect(screen.getByRole('button', { name: fr.preparation.test.copyInvite })).toBeVisible()
  })

  it.each(['waiting', 'pending', 'published', 'rejected', 'onWall'] as const)(
    'always offers a way out of a running test, whichever step it is on (%s)',
    async (state) => {
      scene({ status: 'draft' }, {}, state)

      expect(
        await screen.findByRole('button', { name: fr.preparation.test.eraseTest }),
      ).toBeVisible()
      expect(screen.getByRole('button', { name: fr.preparation.test.newLink })).toBeVisible()
    },
  )

  it('offers no way out when no test is running', async () => {
    scene()
    await screen.findByText(plain(fr.preparation.test.wallNeedsTest))

    expect(screen.queryByRole('button', { name: fr.preparation.test.eraseTest })).toBeNull()
    expect(screen.queryByRole('button', { name: fr.preparation.test.newLink })).toBeNull()
  })

  it('erases a stuck test from the toolbar, and mints a new link from it', async () => {
    const { api } = scene({ status: 'draft' }, {}, 'waiting')

    await userEvent.click(await screen.findByRole('button', { name: fr.preparation.test.newLink }))
    expect(api.startTestSession).toHaveBeenCalledTimes(1)
    await userEvent.click(screen.getByRole('button', { name: fr.preparation.test.eraseTest }))

    expect(api.endTestSession).toHaveBeenCalledWith('camille-et-sacha')
    expect((await screen.findByRole('status')).textContent).toBe(fr.preparation.test.abandoned)
  })

  it('says how long to wait when the hourly limit of test starts is reached', async () => {
    scene(
      { status: 'draft' },
      {
        startTestSession: vi.fn(async () => {
          throw new ApiError(429, 'rate.limited', { [RETRY_AFTER_DETAIL]: 3593 })
        }),
      },
      'waiting',
    )

    await userEvent.click(await screen.findByRole('button', { name: fr.preparation.test.newLink }))

    expect(await screen.findByText(fr.preparation.test.startLimited(60))).toBeVisible()
    expect(screen.queryByText(fr.errors['rate.limited'])).toBeNull()
  })

  it('keeps the ordinary sentence when the server names no delay', async () => {
    scene(
      { status: 'draft' },
      {
        startTestSession: vi.fn(async () => {
          throw new ApiError(429, 'rate.limited')
        }),
      },
      'waiting',
    )

    await userEvent.click(await screen.findByRole('button', { name: fr.preparation.test.newLink }))

    expect(await screen.findByText(fr.errors['rate.limited'])).toBeVisible()
  })

  it('says the link is shown once when a test is running that this page did not start', async () => {
    scene({ status: 'draft' }, {}, 'waiting')

    expect(await screen.findByText(fr.preparation.test.linkLost)).toBeVisible()
    expect(screen.queryByRole('img', { name: fr.preparation.test.qrLabel })).toBeNull()
  })

  it('waits for the photograph, then offers the decision the moderators will make', async () => {
    const { api, set } = scene({ status: 'draft' }, {}, 'waiting')
    expect(await screen.findByText(fr.preparation.test.waitingPhoto)).toBeVisible()

    await set('pending')
    const validate = await screen.findByRole('button', { name: fr.preparation.test.validate })
    await waitFor(() => expect(validate).toBeEnabled())
    await userEvent.click(validate)

    expect(api.moderate).toHaveBeenCalledWith('camille-et-sacha', 'test-photo', 'publish')
  })

  it('says the photograph is published once it is, and decides nothing itself', async () => {
    const { api } = scene({ status: 'draft' }, {}, 'published')

    expect(await screen.findByText(fr.preparation.test.publishedPhoto)).toBeVisible()
    expect(api.moderate).not.toHaveBeenCalled()
  })

  it('says the photograph is published at once when moderation is automatic', async () => {
    scene(withModeration('draft', 'auto'), {}, 'published')

    expect((await screen.findByText(plain(fr.preparation.test.autoPublished))).textContent).toBe(
      fr.preparation.test.autoPublished,
    )
  })

  it('stops at a refused photograph and offers to start again', async () => {
    const { api } = scene({ status: 'draft' }, {}, 'rejected')

    expect((await screen.findByText(plain(fr.preparation.test.rejectedPhoto))).textContent).toBe(
      fr.preparation.test.rejectedPhoto,
    )
    await userEvent.click(screen.getByRole('button', { name: fr.preparation.test.restart }))

    expect(api.startTestSession).toHaveBeenCalled()
  })

  it('says the photograph is not on the wall yet while it waits', async () => {
    scene({ status: 'draft' }, {}, 'waiting')
    await screen.findByText(fr.preparation.test.waitingPhoto)

    expect(within(step(4)).getByText(fr.preparation.test.notYetOnWall)).toBeVisible()
  })

  it('needs the wall opened before it asks whether the photograph is on it', async () => {
    const { set } = scene({ status: 'draft' }, {}, 'waiting')
    await screen.findByText(fr.preparation.test.waitingPhoto)

    await set('published', false)

    expect(await within(step(4)).findByText(fr.preparation.test.needWall)).toBeVisible()
    expect(screen.queryByRole('button', { name: fr.preparation.test.yes })).toBeNull()
  })

  it('erases the rehearsal and says it is done when the host sees the photograph on the wall', async () => {
    const { api, set } = scene({ status: 'draft' }, {}, 'waiting')
    await screen.findByText(fr.preparation.test.waitingPhoto)
    await set('onWall')

    await userEvent.click(await screen.findByRole('button', { name: fr.preparation.test.yes }))

    expect(api.endTestSession).toHaveBeenCalledWith('camille-et-sacha')
    expect((await screen.findByRole('status')).textContent).toBe(fr.preparation.test.finished)
  })

  // Spec 54, 1.4: a wall looked at for less than its first heartbeat showed the photograph all the same.
  it('counts the wall as seen once it has shown the test photograph, whatever was recorded', async () => {
    const { set } = scene()
    await userEvent.click(await screen.findByRole('button', { name: fr.preparation.test.start }))

    await set('onWall', false)

    expect(await within(step(4)).findByText(fr.preparation.test.onWall)).toBeVisible()
    expect(within(step(4)).queryByText(fr.preparation.test.needWall)).toBeNull()
    expect(step(1)).toHaveAttribute('data-done', 'true')
  })

  // Spec 54, 1.3: an orange notice about a link that nobody needs any more.
  it.each(['pending', 'published', 'rejected', 'onWall'] as const)(
    'drops the notice about the lost link once the photograph has been received (%s)',
    async (state) => {
      const { set } = scene({ status: 'draft' }, {}, 'waiting')
      await screen.findByText(fr.preparation.test.linkLost)

      await set(state)

      await waitFor(() => expect(screen.queryByText(fr.preparation.test.linkLost)).toBeNull())
    },
  )

  it('drops the warning about the public wall once the photograph has been received', async () => {
    const { set } = scene(withModeration('live', 'auto'), {}, 'waiting')
    await screen.findByText(plain(fr.preparation.test.liveAutoWarning))

    await set('published')

    await waitFor(() =>
      expect(screen.queryByText(plain(fr.preparation.test.liveAutoWarning))).toBeNull(),
    )
  })

  it('lists the usual causes when the photograph is not seen, keeps the session, and can give up', async () => {
    const { api, set } = scene({ status: 'draft' }, {}, 'waiting')
    await screen.findByText(fr.preparation.test.waitingPhoto)
    await set('onWall')

    await userEvent.click(await screen.findByRole('button', { name: fr.preparation.test.no }))

    expect(screen.getByText(fr.preparation.test.causeOtherEvent)).toBeVisible()
    expect(screen.getByText(plain(fr.preparation.test.causeSleeping))).toBeVisible()
    expect(api.endTestSession).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: fr.preparation.test.abandon }))

    expect(api.endTestSession).toHaveBeenCalled()
    expect((await screen.findByRole('status')).textContent).toBe(fr.preparation.test.abandoned)
  })

  it('warns a live event with automatic moderation that the photograph will be on the public wall', async () => {
    scene(withModeration('live', 'auto'))

    expect((await screen.findByText(plain(fr.preparation.test.liveAutoWarning))).textContent).toBe(
      fr.preparation.test.liveAutoWarning,
    )
  })

  it.each([
    ['a live event with manual moderation', withModeration('live', 'manual')],
    ['a draft with automatic moderation', withModeration('draft', 'auto')],
  ])('does not warn %s', async (_name, event) => {
    scene(event)

    await screen.findByText(plain(fr.preparation.test.wallNeedsTest))
    expect(screen.queryByText(plain(fr.preparation.test.liveAutoWarning))).toBeNull()
  })

  it('on a phone, skips the QR code and offers the guest link and the wall link instead', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: true,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }))
    scene()
    await userEvent.click(await screen.findByRole('button', { name: fr.preparation.test.start }))

    expect(
      await screen.findByRole('link', { name: fr.preparation.test.openOnPhone }),
    ).toHaveAttribute('href', 'http://localhost:4300/join/H7K2QM?test=the-key')
    expect(screen.queryByRole('img', { name: fr.preparation.test.qrLabel })).toBeNull()
    expect(screen.getByRole('button', { name: fr.preparation.test.wallCopy })).toBeVisible()
  })

  it('marks a step done in words as well as with a tick', async () => {
    scene({ status: 'draft' }, {}, 'waiting')
    await screen.findByText(fr.preparation.test.waitingPhoto)

    expect(step(1)).toHaveAttribute('data-done', 'true')
    expect(within(step(1)).getByText(new RegExp(fr.preparation.done))).toBeInTheDocument()
    expect(step(3)).toHaveAttribute('data-done', 'false')
  })
})
