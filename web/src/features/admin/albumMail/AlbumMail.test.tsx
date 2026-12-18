import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
import { renderWithProviders } from '../../../testing/renderWithProviders'
import type { AlbumMailRoundDto } from '../../../lib/api/dto'
import { fakeApi } from '../../../testing/renderWithProviders'
import { AlbumMailDegraded, AlbumMailStatus, AlbumMailTick } from './AlbumMail'

void render

describe('AlbumMailTick', () => {
  it('is not offered when no guest would be written to', () => {
    renderWithProviders(<AlbumMailTick audience={0} checked={false} onChange={() => undefined} />)

    expect(screen.queryByRole('checkbox')).toBeNull()
  })

  it('says how many guests will be e-mailed, and that the host never sees their addresses', () => {
    renderWithProviders(<AlbumMailTick audience={42} checked={false} onChange={() => undefined} />)

    expect(screen.getByRole('checkbox', { name: fr.albumCard.mailTick(42) })).not.toBeChecked()
    expect(fr.albumCard.mailTick(42)).toBe(
      'Envoyer aussi le lien par e-mail aux 42 invités qui l’ont demandé',
    )
    expect(screen.getByText(fr.albumCard.mailHint)).toBeVisible()
  })

  it('speaks of one guest in the singular and reports a change', async () => {
    const onChange = vi.fn()
    renderWithProviders(<AlbumMailTick audience={1} checked={false} onChange={onChange} />)

    await userEvent.click(
      screen.getByRole('checkbox', {
        name: 'Envoyer aussi le lien par e-mail à l’invité qui l’a demandé',
      }),
    )

    expect(onChange).toHaveBeenCalledWith(true)
  })
})

describe('AlbumMailStatus', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  const round = (over: Partial<AlbumMailRoundDto> = {}): AlbumMailRoundDto => ({
    planned: 3,
    sent: 0,
    unsent: 0,
    done: false,
    ...over,
  })
  const show = (
    answers: (AlbumMailRoundDto | null)[],
    initial: AlbumMailRoundDto | null = null,
  ) => {
    const albumMailRound = vi.fn()
    for (const answer of answers) albumMailRound.mockResolvedValueOnce({ round: answer })
    albumMailRound.mockResolvedValue({ round: answers.at(-1) ?? null })
    const api = fakeApi({ albumMailRound })
    const view = renderWithProviders(
      <AlbumMailStatus slug="fete" sending={3} initial={initial} />,
      {
        api,
      },
    )
    return { albumMailRound, ...view }
  }
  const tick = async (ms: number) => {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms)
    })
  }

  it('says the mails are leaving until the server has answered, then follows the server', async () => {
    const { albumMailRound } = show([
      round({ planned: 2, sent: 1 }),
      round({ planned: 2, sent: 2, done: true }),
    ])

    expect(screen.getByRole('status')).toHaveTextContent('Envoi du lien à 3 invités…')
    await tick(1000)
    expect(albumMailRound).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('status')).toHaveTextContent('Envoi du lien à 2 invités…')
    await tick(2000)
    expect(screen.getByRole('status')).toHaveTextContent('Envoyé à 2 invités')
  })

  it('has no limit on the number of tries while the round is in flight, but waits longer each time, up to a ceiling', async () => {
    const { albumMailRound } = show([round()])

    await tick(1000)
    expect(albumMailRound).toHaveBeenCalledTimes(1)
    await tick(1499)
    expect(albumMailRound).toHaveBeenCalledTimes(1)
    await tick(1)
    expect(albumMailRound).toHaveBeenCalledTimes(2)
    await tick(10 * 60 * 1000)
    expect(albumMailRound.mock.calls.length).toBeGreaterThan(60)
    const before = albumMailRound.mock.calls.length
    await tick(10_000)
    expect(albumMailRound.mock.calls.length - before).toBe(1)
    expect(screen.getByRole('status')).toHaveTextContent('Envoi du lien à 3 invités…')
  })

  it('stops asking once the server says the round is over', async () => {
    const { albumMailRound } = show([round({ sent: 3, done: true })])

    await tick(1000)
    await tick(60_000)

    expect(albumMailRound).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('status')).toHaveTextContent('Envoyé à 3 invités')
  })

  it('stops asking when the page goes', async () => {
    const { albumMailRound, unmount } = show([round()])
    await tick(1000)
    unmount()

    await tick(60_000)

    expect(albumMailRound).toHaveBeenCalledTimes(1)
  })

  it('aborts the read in flight when the page goes', async () => {
    const signals: (AbortSignal | undefined)[] = []
    const albumMailRound = vi.fn(async (_slug: string, signal?: AbortSignal) => {
      signals.push(signal)
      return new Promise<never>(() => undefined)
    })
    const { unmount } = renderWithProviders(
      <AlbumMailStatus slug="fete" sending={1} initial={null} />,
      { api: fakeApi({ albumMailRound }) },
    )
    await tick(1000)
    expect(signals[0]?.aborted).toBe(false)

    unmount()

    expect(signals[0]?.aborted).toBe(true)
  })

  it('keeps asking, no faster, when a read fails', async () => {
    const albumMailRound = vi
      .fn()
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValue({ round: round({ sent: 1, done: true }) })
    renderWithProviders(<AlbumMailStatus slug="fete" sending={1} initial={null} />, {
      api: fakeApi({ albumMailRound }),
    })

    await tick(1000)
    expect(screen.getByRole('status')).toHaveTextContent('Envoi du lien à 1 invité…')
    await tick(1500)

    expect(screen.getByRole('status')).toHaveTextContent('Envoyé à 1 invité')
  })

  it('says nothing when the server has no round for the link', async () => {
    show([null])

    await tick(1000)

    expect(screen.queryByRole('status')).toBeNull()
  })

  it('says how many did not leave, neutrally, and what a new link does', async () => {
    show([], round({ planned: 3, sent: 2, unsent: 1, done: true }))

    expect(screen.getByRole('status')).toHaveTextContent(
      '2 envoyés, 1 n’a pas pu partir (limite d’envois du jour ou refus de la messagerie). Un nouveau lien, avec la case cochée, sera envoyé à tous les invités.',
    )
  })

  it('does not ask again for a round the page already knows is over', async () => {
    const { albumMailRound } = show([], round({ sent: 1, unsent: 1, done: true }))

    await tick(60_000)

    expect(albumMailRound).not.toHaveBeenCalled()
  })

  it('speaks of one guest in the singular', () => {
    show([], round({ planned: 1, sent: 1, done: true }))

    expect(screen.getByRole('status')).toHaveTextContent('Envoyé à 1 invité')
  })
})

describe('AlbumMailDegraded', () => {
  it('says without alarm that the link is made and the mails could not be set up', () => {
    renderWithProviders(<AlbumMailDegraded />)

    expect(screen.getByTestId('album-mail-degraded')).toHaveTextContent(fr.albumCard.mailDegraded)
  })
})
