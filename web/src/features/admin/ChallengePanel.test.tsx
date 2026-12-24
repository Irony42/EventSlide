import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError } from '../../lib/http'
import { fr } from '../../lib/i18n/fr'
import { aMission, fakeApi, renderWithProviders } from '../../testing/renderWithProviders'
import { ChallengePanel } from './ChallengePanel'
import buttonStyles from '../../design-system/components/Button.module.css'
import type { Api } from '../../lib/api/client'
import type { HostChallengeResponse } from '../../lib/api/dto'

const SLUG = 'camille-et-sacha'

const SELFIE = aMission({ id: 'm1', prompt: 'un selfie avec votre voisin' })
const DANCE = aMission({ id: 'm2', prompt: 'la première danse' })

const apiWith = (overrides: Partial<Api> = {}): Api =>
  fakeApi({
    listMissions: vi.fn(async () => ({ items: [SELFIE, DANCE] })),
    ...overrides,
  })

const render = (api: Api, live = true) =>
  renderWithProviders(<ChallengePanel slug={SLUG} live={live} />, { api })

/** A challenge that runs `leftMs` more on the server's clock, read from a server `offsetMs` behind. */
const running = (leftMs: number, offsetMs = 0): HostChallengeResponse => {
  const serverNowMs = Date.now() + offsetMs
  return {
    serverNowMs,
    recent: [],
    challenge: {
      id: 'c1',
      missionId: 'm1',
      prompt: 'un selfie avec votre voisin',
      startedAt: new Date(serverNowMs - 10_000).toISOString(),
      endsAt: new Date(serverNowMs + leftMs).toISOString(),
      state: 'running',
      answers: null,
    },
  }
}

describe('ChallengePanel', () => {
  beforeEach(() => {
    // Only the clock and the interval: promises and `waitFor` keep running on real timers.
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(new Date('2026-06-20T21:00:00.000Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const typeInto = async (user: ReturnType<typeof userEvent.setup>, text: string) => {
    const box = await screen.findByLabelText(fr.challenge.prompt)
    await user.clear(box)
    await user.type(box, text)
  }

  it('launches the text the host typed, for two minutes by default, with no mission', async () => {
    const startChallenge = vi.fn(apiWith().startChallenge)
    render(apiWith({ startChallenge }))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    await typeInto(user, '  Un toast ')
    await user.click(screen.getByRole('button', { name: fr.challenge.launch }))

    expect(startChallenge).toHaveBeenCalledWith(SLUG, { prompt: 'Un toast', durationSeconds: 120 })
  })

  it('cannot launch with an empty text', async () => {
    render(apiWith())
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    expect(await screen.findByRole('button', { name: fr.challenge.launch })).toBeDisabled()
    await typeInto(user, '   ')
    expect(screen.getByRole('button', { name: fr.challenge.launch })).toBeDisabled()
  })

  it('fills the box from a ready-made idea, which the host may correct', async () => {
    const startChallenge = vi.fn(apiWith().startChallenge)
    render(apiWith({ startChallenge }))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    await user.click(await screen.findByRole('button', { name: fr.challenge.ideas[0] }))
    expect(screen.getByLabelText(fr.challenge.prompt)).toHaveValue(fr.challenge.ideas[0])
    await user.click(screen.getByRole('button', { name: fr.challenge.launch }))

    expect(startChallenge).toHaveBeenCalledWith(SLUG, {
      prompt: fr.challenge.ideas[0],
      durationSeconds: 120,
    })
  })

  it('puts the duration and the launch right under the text, before any suggestion (spec 55, 3.12)', async () => {
    render(apiWith())
    const box = await screen.findByLabelText(fr.challenge.prompt)
    const launch = screen.getByRole('button', { name: fr.challenge.launch })
    const duration = screen.getByLabelText(fr.challenge.duration)
    const ideas = screen.getByRole('group', { name: fr.challenge.ideasTitle })
    const after = (first: Node, then: Node) =>
      Boolean(first.compareDocumentPosition(then) & Node.DOCUMENT_POSITION_FOLLOWING)

    expect(after(box, duration)).toBe(true)
    expect(after(duration, launch)).toBe(true)
    expect(after(launch, ideas)).toBe(true)
    expect(launch).toHaveClass(buttonStyles['primary'] ?? 'missing')
  })

  it('shows four ideas and keeps the others one touch away', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(apiWith())
    const group = await screen.findByRole('group', { name: fr.challenge.ideasTitle })
    const shown = () =>
      fr.challenge.ideas.filter((idea) => screen.queryByRole('button', { name: idea }))

    expect(shown()).toEqual(fr.challenge.ideas.slice(0, 4))
    const more = within(group).getByRole('button', { name: fr.challenge.moreIdeas })
    expect(more).toHaveAttribute('aria-expanded', 'false')

    await user.click(more)
    expect(shown()).toEqual(fr.challenge.ideas)

    await user.click(within(group).getByRole('button', { name: fr.challenge.fewerIdeas }))
    expect(shown()).toEqual(fr.challenge.ideas.slice(0, 4))
  })

  it('offers the last texts of the event and fills the box from one', async () => {
    const getChallenge = vi.fn(async () => ({
      serverNowMs: Date.now(),
      challenge: null,
      recent: ['Le plus beau selfie'],
    }))
    render(apiWith({ getChallenge }))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    await user.click(await screen.findByRole('button', { name: 'Le plus beau selfie' }))

    expect(screen.getByLabelText(fr.challenge.prompt)).toHaveValue('Le plus beau selfie')
  })

  it('sends the mission as a link when its text is taken as it is', async () => {
    const startChallenge = vi.fn(apiWith().startChallenge)
    render(apiWith({ startChallenge }))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    await user.click(await screen.findByRole('button', { name: 'la première danse' }))
    await user.click(screen.getByRole('button', { name: fr.challenge.launch }))

    expect(startChallenge).toHaveBeenCalledWith(SLUG, {
      prompt: 'la première danse',
      missionId: 'm2',
      durationSeconds: 120,
    })
  })

  it('cuts the link to the mission once its text is corrected', async () => {
    const startChallenge = vi.fn(apiWith().startChallenge)
    render(apiWith({ startChallenge }))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    await user.click(await screen.findByRole('button', { name: 'la première danse' }))
    await user.type(screen.getByLabelText(fr.challenge.prompt), '!')
    await user.click(screen.getByRole('button', { name: fr.challenge.launch }))

    expect(startChallenge).toHaveBeenCalledWith(SLUG, {
      prompt: 'la première danse!',
      durationSeconds: 120,
    })
  })

  it('launches with the duration the host chose', async () => {
    const startChallenge = vi.fn(apiWith().startChallenge)
    render(apiWith({ startChallenge }))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    await typeInto(user, 'Un toast')
    await user.selectOptions(screen.getByLabelText(fr.challenge.duration), '300')
    await user.click(screen.getByRole('button', { name: fr.challenge.launch }))

    expect(startChallenge).toHaveBeenCalledWith(SLUG, { prompt: 'Un toast', durationSeconds: 300 })
  })

  it('needs no mission at all, and offers no mission list without one', async () => {
    render(apiWith({ listMissions: vi.fn(async () => ({ items: [] })) }))

    await screen.findByLabelText(fr.challenge.prompt)

    expect(screen.queryByRole('group', { name: fr.challenge.fromMission })).toBeNull()
  })

  it('stops at sixty characters, counted like the server: a flag is two, not four', async () => {
    const user = userEvent.setup()
    render(apiWith())
    const box = await screen.findByLabelText(fr.challenge.prompt)
    const flag = String.fromCodePoint(0x1f1eb, 0x1f1f7)

    // No HTML maxlength: it counts UTF-16 units and would stop thirty flags at fifteen.
    expect(box).not.toHaveAttribute('maxlength')
    await user.click(box)
    await user.paste(flag.repeat(30) + 'abc')

    expect([...(box as HTMLInputElement).value]).toHaveLength(60)
    expect((box as HTMLInputElement).value).toBe(flag.repeat(30))
  })

  it('offers the four durations the interface promises', async () => {
    render(apiWith())

    const select = await screen.findByLabelText(fr.challenge.duration)

    expect([...select.querySelectorAll('option')].map((option) => option.value)).toEqual([
      '60',
      '120',
      '300',
      '600',
    ])
  })

  it('refuses to launch on an event that is not live, and says so', async () => {
    render(apiWith(), false)

    expect(await screen.findByText(fr.challenge.notOpen)).toBeVisible()
    expect(screen.getByRole('button', { name: fr.challenge.launch })).toBeDisabled()
  })

  it('shows the server’s refusal, and does not pretend it started', async () => {
    const startChallenge = vi.fn(async () => {
      throw new ApiError(409, 'challenge.alreadyRunning')
    })
    render(apiWith({ startChallenge }))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    await typeInto(user, 'Un toast')
    await user.click(screen.getByRole('button', { name: fr.challenge.launch }))

    expect(await screen.findByText(fr.errors['challenge.alreadyRunning'])).toBeVisible()
  })

  it('counts down against the server clock, whatever this machine’s clock says', async () => {
    // This machine runs three minutes ahead of the server: a naive `endsAt - Date.now()` would
    // read "0:00". The server's clock said 102 s were left.
    render(apiWith({ getChallenge: vi.fn(async () => running(102_000, -180_000)) }))

    expect(await screen.findByText(fr.challenge.remaining('1:42'))).toBeVisible()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    expect(screen.getByText(fr.challenge.remaining('1:41'))).toBeVisible()
  })

  it('measures a challenge just launched against the clock now, not against the page opening', async () => {
    // The page was opened ten minutes ago with nothing running: its tick has not run since. The
    // first second of a new challenge must not read the mount-time instant (an inflated 11:42).
    let launched = false
    const getChallenge = vi.fn(async () =>
      launched
        ? running(102_000)
        : ({
            serverNowMs: Date.now(),
            challenge: null,
            recent: [],
          } satisfies HostChallengeResponse),
    )
    const startChallenge = vi.fn(async () => {
      vi.setSystemTime(Date.now() + 10 * 60_000)
      launched = true
      return apiWith().startChallenge(SLUG, { prompt: 'Un toast', durationSeconds: 120 })
    })
    render(apiWith({ getChallenge, startChallenge }))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    await typeInto(user, 'Un toast')

    await user.click(screen.getByRole('button', { name: fr.challenge.launch }))

    expect(await screen.findByText(fr.challenge.remaining('1:42'))).toBeVisible()
  })

  it('stops the challenge and reads the state again', async () => {
    const getChallenge = vi.fn(async () => running(60_000))
    const stopChallenge = vi.fn(async () => undefined)
    render(apiWith({ getChallenge, stopChallenge }))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    await user.click(await screen.findByRole('button', { name: fr.challenge.stop }))

    expect(stopChallenge).toHaveBeenCalledWith(SLUG)
    await waitFor(() => expect(getChallenge).toHaveBeenCalledTimes(2))
  })

  it('reads the state again once when the countdown reaches zero', async () => {
    const getChallenge = vi.fn(async () => running(2_000))
    render(apiWith({ getChallenge }))
    await screen.findByText(fr.challenge.remaining('0:02'))

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000)
    })

    await waitFor(() => expect(getChallenge).toHaveBeenCalledTimes(2))
  })

  it('stops ticking when it is unmounted', async () => {
    const view = render(apiWith({ getChallenge: vi.fn(async () => running(60_000)) }))
    await screen.findByText(fr.challenge.remaining('1:00'))
    // The countdown interval is armed by an effect after the first paint, so wait for it.
    await vi.waitFor(() => expect(vi.getTimerCount()).toBe(1))

    view.unmount()

    expect(vi.getTimerCount()).toBe(0)
  })
})
