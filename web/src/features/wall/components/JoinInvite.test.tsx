import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { fr } from '../../../lib/i18n/fr'
import { qrPatternOf } from '../../../testing/qrPattern'
import { aWallMission } from '../../../testing/renderWithProviders'
import type { JoinSlot } from '../joinSlot'
import { JoinInvite } from './JoinInvite'
import { JoinQr } from './JoinQr'

const JOIN = { code: 'H7K2QM', url: 'https://photos.example.com/join/H7K2QM' }

const patternFor = (url: string): string => {
  const { container, unmount } = render(<JoinQr url={url} />)
  const drawn = qrPatternOf(container)
  unmount()
  return drawn
}

describe('JoinInvite', () => {
  it.each<[JoinSlot, string]>([
    ['corner', fr.wall.sendPrompt],
    ['band', fr.wall.sendPrompt],
    ['tile', fr.wall.invitePrompt.tile],
    ['cell', fr.wall.invitePrompt.cell],
    ['print', fr.wall.invitePrompt.print],
    ['tag', fr.wall.invitePrompt.tag],
    ['seam', fr.wall.invitePrompt.seam],
  ])('titles the %s with what to do there', (slot, prompt) => {
    render(<JoinInvite join={JOIN} slot={slot} onDismiss={vi.fn()} />)

    expect(screen.getByRole('heading', { name: prompt })).toBeVisible()
  })

  it.each<JoinSlot>(['corner', 'tile', 'cell', 'print', 'tag', 'band', 'seam'])(
    'draws the same code, the server’s link, whatever the dress (%s)',
    (slot) => {
      const { container } = render(<JoinInvite join={JOIN} slot={slot} onDismiss={vi.fn()} />)

      expect(qrPatternOf(container)).toBe(patternFor(JOIN.url))
      expect(screen.getByText(JOIN.code)).toBeVisible()
      expect(screen.getByText(fr.wall.typeCodeAt('photos.example.com'))).toBeVisible()
      // UX pass 07/12, H21: the code is printed once; the address line points at it, it does not repeat it.
      expect(container.textContent?.split(JOIN.code)).toHaveLength(2)
    },
  )

  it.each<JoinSlot>(['corner', 'tile', 'cell', 'print', 'tag', 'band', 'seam'])(
    'draws the QR alone when the host asks for it, in the %s dress',
    (slot) => {
      const { container } = render(
        <JoinInvite join={JOIN} slot={slot} onDismiss={vi.fn()} qrOnly />,
      )

      expect(qrPatternOf(container)).toBe(patternFor(JOIN.url))
      expect(screen.queryByRole('heading')).toBeNull()
      expect(container.textContent).not.toContain(JOIN.code)
      expect(container.textContent).not.toContain('photos.example.com')
      expect(screen.getByTestId('wall-invite')).toHaveAttribute('data-qr-only')
      expect(screen.getByTestId('wall-invite')).toHaveAttribute('data-slot', slot)
    },
  )

  it('names the QR alone with the prompt it no longer prints, and only then', () => {
    const { rerender } = render(<JoinInvite join={JOIN} slot="tile" onDismiss={vi.fn()} qrOnly />)

    expect(screen.getByRole('region', { name: fr.wall.invitePrompt.tile })).toBe(
      screen.getByTestId('wall-invite'),
    )

    rerender(<JoinInvite join={JOIN} slot="tile" onDismiss={vi.fn()} />)
    expect(screen.getByTestId('wall-invite')).not.toHaveAttribute('aria-label')
  })

  it('keeps the host’s prompt above the QR alone, and says nothing about a QR it does not draw', () => {
    const missions = [aWallMission({ prompt: 'un selfie avec la mariée' })]
    const { rerender } = render(
      <JoinInvite join={JOIN} slot="tile" onDismiss={vi.fn()} missions={missions} qrOnly />,
    )

    expect(screen.getByText('un selfie avec la mariée')).toBeVisible()
    expect(screen.queryByText(JOIN.code)).toBeNull()

    rerender(<JoinInvite join={null} slot="tile" onDismiss={vi.fn()} missions={missions} qrOnly />)
    expect(screen.getByTestId('wall-invite')).not.toHaveAttribute('data-qr-only')
  })

  it('marks its close button for the wall to hide with the idle cursor', () => {
    render(<JoinInvite join={JOIN} slot="tile" onDismiss={vi.fn()} />)

    expect(screen.getByRole('button', { name: fr.wall.dismissJoinCard })).toHaveAttribute(
      'data-join-dismiss',
    )
  })
})
