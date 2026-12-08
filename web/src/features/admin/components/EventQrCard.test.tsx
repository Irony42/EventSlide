import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QRCodeSVG } from 'qrcode.react'
import { EventQrCard } from './EventQrCard'
import { fr } from '../../../lib/i18n/fr'
import { renderWithProviders } from '../../../testing/renderWithProviders'

/**
 * How a guest gets in: the code, the link and the QR, compact on screen, with the way to the
 * workshop that prints them on cards.
 *
 * The 1.0 defect this whole component exists to prevent: the QR page emitted
 * `?partyname=` while the upload page read `?party`, so every guest silently uploaded
 * to the default event. The link is a path now, built by the server, and what is
 * asserted below is that the printed square encodes *that* and nothing else.
 */

const JOIN_URL = 'https://photos.example/join/H7K2QM'

const renderCard = (joinUrl = JOIN_URL) =>
  renderWithProviders(
    <EventQrCard eventName="Camille & Sacha" joinCode="H7K2QM" joinUrl={joinUrl} />,
  )

/**
 * The module matrix, as the single `<path>` qrcode.react draws.
 *
 * Two strings never produce the same one, so comparing this against a reference built
 * from the value the card is *supposed* to carry is what makes "the QR points at the
 * wrong thing" a red test rather than a room of guests uploading to the wrong event.
 */
const matrixOf = (root: HTMLElement): string => {
  // The QR's own svg, not a button's glyph; the reference has no plate, so it is its first svg.
  const qr = root.querySelector('[role="img"] svg') ?? root.querySelector('svg')
  if (qr === null) throw new Error('no QR code was drawn')
  // The first path is the quiet-zone background; the modules are the second.
  const paths = qr.querySelectorAll('path')
  const modules = paths[paths.length - 1]
  if (modules === undefined) throw new Error('no QR code was drawn')
  const drawn = modules.getAttribute('d')
  if (drawn === null || drawn.length < 100) throw new Error('the QR code drew no modules')
  return drawn
}

/** The same encoder, at the card's own error-correction level and quiet zone. */
const expectedMatrixFor = (value: string): string => {
  const reference = render(<QRCodeSVG value={value} level="M" marginSize={0} />)
  const matrix = matrixOf(reference.container)
  reference.unmount()
  return matrix
}

describe('EventQrCard', () => {
  it('encodes the join path the server built, not the code on its own', () => {
    const { container } = renderCard()

    expect(matrixOf(container)).toBe(expectedMatrixFor(JOIN_URL))
  })

  it('encodes a different event’s link differently, so two cards are never confusable', () => {
    // The negative half of the assertion above: without it, an encoder that ignored
    // its input entirely would pass.
    const { container } = renderCard('https://photos.example/join/ZX93PL')

    expect(matrixOf(container)).not.toBe(expectedMatrixFor(JOIN_URL))
  })

  it('names the square for a screen reader instead of reading out its paths', () => {
    renderCard()

    expect(screen.getByRole('img', { name: fr.admin.qrAlt('Camille & Sacha') })).toBeVisible()
  })

  it('prints the code under the square, for a guest who cannot scan', () => {
    // A phone with a dead camera app, or a guest holding a paper card in a dark room.
    renderCard()

    expect(screen.getByText('H7K2QM')).toBeVisible()
    // The sentence is the paper's: on screen the card's buttons say what to do with the QR.
    expect(screen.getByText(fr.admin.qrScanPrompt)).toBeInTheDocument()
  })

  it('leads printing to the workshop it is given, and prints nothing itself', () => {
    renderWithProviders(
      <EventQrCard
        eventName="Camille & Sacha"
        joinCode="H7K2QM"
        joinUrl={JOIN_URL}
        printTo="/admin/events/camille-et-sacha/print"
      />,
    )

    expect(screen.getByRole('link', { name: fr.admin.printCards })).toHaveAttribute(
      'href',
      '/admin/events/camille-et-sacha/print',
    )
    expect(screen.queryByRole('button', { name: fr.admin.printCards })).toBeNull()
  })

  it('offers no way to print where there is no workshop', () => {
    renderCard()

    expect(screen.queryByRole('link', { name: fr.admin.printCards })).toBeNull()
  })

  describe('the link, one press from the clipboard', () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
    afterEach(() => {
      if (original === undefined) Reflect.deleteProperty(navigator, 'clipboard')
      else Object.defineProperty(navigator, 'clipboard', original)
    })

    it('copies the link the server built, and says so', async () => {
      const writeText = vi.fn(async () => {})
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
      renderCard()

      await userEvent.click(screen.getByRole('button', { name: fr.admin.copyJoinLink }))

      expect(writeText).toHaveBeenCalledWith(JOIN_URL)
      expect(await screen.findByText(fr.admin.joinLinkCopied)).toBeVisible()
    })

    it('says the link must be selected by hand where the browser refuses the clipboard', async () => {
      Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
      renderCard()

      await userEvent.click(screen.getByRole('button', { name: fr.admin.copyJoinLink }))

      expect(await screen.findByText(fr.admin.joinLinkCopyFailed)).toBeVisible()
      // The link is still on the card to be selected.
      expect(screen.getByRole('link', { name: JOIN_URL })).toHaveAttribute('href', JOIN_URL)
    })
  })

  it('shows the QR and the code full size for a guest at the laptop, and closes again', async () => {
    renderCard()

    await userEvent.click(screen.getByRole('button', { name: fr.admin.qrEnlarge }))

    const dialog = screen.getByRole('dialog', { name: 'Camille & Sacha' })
    expect(
      within(dialog).getByRole('img', { name: fr.admin.qrAlt('Camille & Sacha') }),
    ).toBeVisible()
    expect(within(dialog).getByText('H7K2QM')).toBeVisible()
    expect(matrixOf(dialog)).toBe(expectedMatrixFor(JOIN_URL))

    await userEvent.click(within(dialog).getByRole('button', { name: fr.app.close }))

    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
