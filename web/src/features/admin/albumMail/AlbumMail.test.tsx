import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
import { renderWithProviders } from '../../../testing/renderWithProviders'
import { AlbumMailStatus, AlbumMailTick } from './AlbumMail'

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

  const show = (sent: number, unsent: number, reload = vi.fn()) => {
    renderWithProviders(<AlbumMailStatus sending={3} sent={sent} unsent={unsent} reload={reload} />)
    return reload
  }

  it('says the mails are leaving while the round is not accounted for, and asks again', () => {
    const reload = show(1, 0)

    expect(screen.getByRole('status')).toHaveTextContent('Envoi du lien à 3 invités…')
    act(() => void vi.advanceTimersByTime(2000))
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('stops asking after a handful of tries', () => {
    const reload = show(0, 0)

    act(() => void vi.advanceTimersByTime(60_000))

    expect(reload.mock.calls.length).toBeLessThanOrEqual(8)
    expect(reload.mock.calls.length).toBeGreaterThan(0)
  })

  it('says how many guests it was sent to, and stops asking', () => {
    const reload = show(3, 0)

    expect(screen.getByRole('status')).toHaveTextContent('Envoyé à 3 invités')
    act(() => void vi.advanceTimersByTime(10_000))
    expect(reload).not.toHaveBeenCalled()
  })

  it('says how many did not leave, with the reason, when the day’s limit held some', () => {
    show(2, 1)

    expect(screen.getByRole('status')).toHaveTextContent(
      '2 envoyés, 1 non parti : limite d’envois du jour.',
    )
  })

  it('speaks of one guest in the singular', () => {
    renderWithProviders(
      <AlbumMailStatus sending={1} sent={1} unsent={0} reload={() => undefined} />,
    )

    expect(screen.getByRole('status')).toHaveTextContent('Envoyé à 1 invité')
  })
})
