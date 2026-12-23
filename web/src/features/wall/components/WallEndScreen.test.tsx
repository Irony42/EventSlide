import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { fr } from '../../../lib/i18n/fr'
import { WallEndScreen } from './WallEndScreen'

describe('WallEndScreen', () => {
  it('thanks the room under the event name, with a heart medallion and the Merci eyebrow', () => {
    render(<WallEndScreen eventName="Camille & Sacha" />)

    const screenEl = screen.getByTestId('wall-empty')
    expect(screen.getByRole('heading', { name: 'Camille & Sacha' })).toBeVisible()
    expect(within(screenEl).getByText(fr.carton.eyebrowThanks)).toBeVisible()
    expect(within(screenEl).getByRole('img', { name: fr.carton.sealClosed })).toBeVisible()
    expect(screen.getByTestId('wall-empty-title')).toHaveTextContent(fr.wall.emptyClosed)
    expect(screenEl.querySelector('[data-ornament]')).not.toBeNull()
  })

  it('draws the heart as an outline medallion, never a filled seal', () => {
    render(<WallEndScreen eventName="Camille & Sacha" />)

    const heart = within(screen.getByTestId('wall-empty')).getByRole('img', {
      name: fr.carton.sealClosed,
    })
    expect(heart).toHaveAttribute('data-icon', 'heart')
    expect(heart).not.toHaveAttribute('data-state')
    expect(heart.querySelector('svg')).not.toBeNull()
  })

  it('invites nobody: no QR, no code, no welcome', () => {
    render(<WallEndScreen eventName="Camille & Sacha" />)

    expect(screen.queryByTestId('wall-join')).toBeNull()
    expect(screen.queryByText(fr.carton.eyebrowWelcome)).toBeNull()
    expect(screen.queryByText(fr.carton.scanPrompt)).toBeNull()
    expect(screen.queryByText(fr.carton.eyebrowShare)).toBeNull()
  })

  it('reads the day in the evening’s zone, never the screen’s (spec 54)', () => {
    render(
      <WallEndScreen
        eventName="Camille & Sacha"
        startsAt="2026-12-12T23:00:00.000Z"
        timeZone="Pacific/Auckland"
      />,
    )

    expect(screen.getByTestId('wall-empty-date')).toHaveTextContent('13 décembre 2026')
  })

  it('prints the day when the host gave a start, and nothing in its place when not', () => {
    const { rerender } = render(
      <WallEndScreen eventName="Camille & Sacha" startsAt="2026-12-12T12:00:00.000Z" />,
    )

    expect(screen.getByTestId('wall-empty-date')).toHaveTextContent('12 décembre 2026')

    rerender(<WallEndScreen eventName="Camille & Sacha" />)

    expect(screen.queryByTestId('wall-empty-date')).toBeNull()
  })
})
