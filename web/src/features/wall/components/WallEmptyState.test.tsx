import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { fr } from '../../../lib/i18n/fr'
import { qrPatternOf } from '../../../testing/qrPattern'
import { JoinQr } from './JoinQr'
import { WallEmptyState } from './WallEmptyState'

const JOIN = { code: 'H7K2QM', url: 'https://photos.example.com/join/H7K2QM' }

/** The pattern {@link JoinQr} draws for a link the test names, as the reference to compare. */
const patternFor = (url: string): string => {
  const { container, unmount } = render(<JoinQr url={url} />)
  const drawn = qrPatternOf(container)
  unmount()
  return drawn
}

describe('WallEmptyState', () => {
  it('encodes the link the server sent, not the address this screen was opened on', () => {
    // The wall built this URL itself from `window.location.origin` until now. That is the
    // address the *projector* was pointed at: a mini-PC on the venue's LAN printed a QR
    // for a hostname no guest's phone can resolve, and a box behind a TLS terminator
    // printed plain `http`, on which the `Secure` guest cookie is never sent. Nothing on
    // screen said so — the six characters underneath were right the whole time, which is
    // exactly the shape of §9 trap 1.
    render(<WallEmptyState eventName="Camille & Sacha" join={JOIN} />)

    const drawn = qrPatternOf(screen.getByTestId('wall-join'))

    expect(drawn).toBe(patternFor(JOIN.url))
    expect(drawn).not.toBe(patternFor(`${window.location.origin}/join/${JOIN.code}`))
  })

  it('still invites the room, and prints no QR at all, when the server sends no join link', () => {
    // No QR is a gap a host works around with the printed cards on the tables. A QR
    // pointing somewhere wrong is a guest standing in a corner scanning nothing, and
    // saying nothing to anybody about it. So the block goes rather than falling back.
    render(<WallEmptyState eventName="Camille & Sacha" join={null} />)

    expect(screen.getByText(fr.wall.empty)).toBeVisible()
    expect(screen.getByRole('heading', { name: 'Camille & Sacha' })).toBeVisible()
    expect(screen.queryByTestId('wall-join')).toBeNull()
    expect(screen.queryByTitle(fr.wall.qrTitle)).toBeNull()
  })

  it('says scan, snap, send, and reads the code out in characters as well, for the table that cannot scan', () => {
    render(<WallEmptyState eventName="Camille & Sacha" join={JOIN} />)

    expect(screen.getByText(JOIN.code)).toBeVisible()
    expect(screen.getByText(fr.carton.scanPrompt)).toBeVisible()
  })

  it('says where to type the code, for the phone that cannot read the QR (MUR-7)', () => {
    render(<WallEmptyState eventName="Camille & Sacha" join={JOIN} />)

    expect(screen.getByText(fr.wall.typeCodeAt('photos.example.com'))).toBeVisible()
  })

  it('prints the code once: the address line points at it and does not repeat it (UX pass 07/12, H21)', () => {
    const { container } = render(<WallEmptyState eventName="Camille & Sacha" join={JOIN} />)

    expect(container.textContent?.split(JOIN.code)).toHaveLength(2)
  })

  it('draws no address when the link carries none it could name', () => {
    render(<WallEmptyState eventName="Camille & Sacha" join={{ code: JOIN.code, url: 'nope' }} />)

    expect(screen.queryByText(/photos.example/)).toBeNull()
    expect(screen.getByText(JOIN.code)).toBeVisible()
  })

  it('draws the host logo above the name, and nothing when there is none', () => {
    const url = `/api/events/camille/logo/${'c'.repeat(64)}`
    const { rerender } = render(
      <WallEmptyState eventName="Camille & Sacha" join={JOIN} logoUrl={url} />,
    )

    expect(screen.getByRole('img', { name: 'Logo de Camille & Sacha' }).getAttribute('src')).toBe(
      url,
    )

    rerender(<WallEmptyState eventName="Camille & Sacha" join={JOIN} />)

    expect(screen.queryByTestId('host-logo')).toBeNull()
  })

  describe('the carton (spec 42, 2.5)', () => {
    it('welcomes under an eyebrow, with the initials of the evening when there is no logo', () => {
      render(<WallEmptyState eventName="Léa fête ses 40 ans" join={JOIN} />)

      expect(screen.getByText(fr.carton.eyebrowWelcome)).toBeVisible()
      expect(screen.getByText('LF')).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'Léa fête ses 40 ans' })).toBeVisible()
    })

    it('draws the host logo instead of the initials when there is one', () => {
      const url = `/api/events/camille/logo/${'c'.repeat(64)}`
      render(<WallEmptyState eventName="Léa fête ses 40 ans" join={JOIN} logoUrl={url} />)

      expect(screen.getByTestId('host-logo')).toBeInTheDocument()
      expect(screen.queryByText('LF')).toBeNull()
    })

    it('titles the QR card with the sharing eyebrow, and only while guests may send', () => {
      const { rerender } = render(<WallEmptyState eventName="Camille & Sacha" join={JOIN} />)

      expect(
        within(screen.getByTestId('wall-join')).getByText(fr.carton.eyebrowShare),
      ).toBeVisible()

      rerender(<WallEmptyState eventName="Camille & Sacha" join={JOIN} acceptsGuests={false} />)

      expect(screen.queryByText(fr.carton.eyebrowShare)).toBeNull()
    })

    it.each([true, false])(
      'reads the day in the evening’s zone, never the screen’s, open or closed: %s (spec 54)',
      (acceptsGuests) => {
        render(
          <WallEmptyState
            eventName="Camille & Sacha"
            join={JOIN}
            acceptsGuests={acceptsGuests}
            startsAt="2026-12-12T13:00:00.000Z"
            timeZone="Pacific/Auckland"
          />,
        )

        expect(screen.getByTestId('wall-empty-date')).toHaveTextContent('13 décembre 2026')
      },
    )

    it('prints the day when the host gave a start, and nothing in its place when not', () => {
      const { rerender } = render(
        <WallEmptyState
          eventName="Camille & Sacha"
          join={JOIN}
          startsAt="2026-12-12T12:00:00.000Z"
        />,
      )

      expect(screen.getByTestId('wall-empty-date')).toHaveTextContent('12 décembre 2026')

      rerender(<WallEmptyState eventName="Camille & Sacha" join={JOIN} />)

      expect(screen.queryByTestId('wall-empty-date')).toBeNull()
    })

    it('keeps the welcome message as the host wrote it, in the hand note', () => {
      render(
        <WallEmptyState eventName="Camille & Sacha" join={JOIN} welcomeMessage="Ligne 1 Ligne 2" />,
      )

      expect(screen.getByTestId('wall-welcome')).toHaveTextContent('Ligne 1 Ligne 2')
    })
  })

  describe('once the host has closed the event (MUR-3)', () => {
    it('prints neither the QR nor the code nor the address, and thanks the room instead', () => {
      render(<WallEmptyState eventName="Camille & Sacha" join={JOIN} acceptsGuests={false} />)

      expect(screen.queryByTestId('wall-join')).toBeNull()
      expect(screen.queryByTitle(fr.wall.qrTitle)).toBeNull()
      expect(screen.queryByText(JOIN.code)).toBeNull()
      expect(screen.queryByText(fr.carton.scanPrompt)).toBeNull()
      expect(screen.queryByText(fr.wall.empty)).toBeNull()
      expect(screen.getByText(fr.wall.emptyClosed)).toBeVisible()
      expect(screen.getByRole('heading', { name: 'Camille & Sacha' })).toBeVisible()
    })

    it('becomes the Merci end screen: no Bienvenue, a seal and the thanks eyebrow (front audit #5)', () => {
      render(<WallEmptyState eventName="Camille & Sacha" join={JOIN} acceptsGuests={false} />)

      expect(screen.queryByText(fr.carton.eyebrowWelcome)).toBeNull()
      expect(screen.getByText(fr.carton.eyebrowThanks)).toBeVisible()
      expect(screen.getByRole('img', { name: fr.carton.sealClosed })).toBeVisible()
    })
  })
})

describe('the waiting screen of a disposable-camera evening', () => {
  it('says it is waiting for a reveal, so a short screen can give the room back', () => {
    const draw = (waiting: boolean) =>
      render(
        <WallEmptyState
          eventName="Camille & Sacha"
          join={JOIN}
          acceptsGuests
          reveal={waiting ? { atMs: null, readyCount: 3, offsetMs: 0 } : null}
        />,
      ).container.querySelector('[data-testid="wall-empty"]')

    expect(draw(true)?.hasAttribute('data-reveal')).toBe(true)
    expect(draw(false)?.hasAttribute('data-reveal')).toBe(false)
  })
})
