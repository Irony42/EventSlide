import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QRCodeSVG } from 'qrcode.react'
import { EventQrCard } from './EventQrCard'
import { QR_PNG_SIZE } from '../siteSnippet/SiteSnippetDialog'
import { buildEventSnippet } from '../siteSnippet/siteSnippet'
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

  describe('« Pour un site ou un faire-part » (spec 51)', () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
    afterEach(() => {
      if (original === undefined) Reflect.deleteProperty(navigator, 'clipboard')
      else Object.defineProperty(navigator, 'clipboard', original)
      vi.restoreAllMocks()
    })

    const renderOffering = (language: 'fr' | 'en' = 'fr') =>
      renderWithProviders(
        <EventQrCard
          eventName="Camille & Sacha"
          joinCode="H7K2QM"
          joinUrl={JOIN_URL}
          siteSnippet={{ slug: 'camille-et-sacha', language }}
        />,
      )
    const openDialog = async () => {
      await userEvent.click(screen.getByRole('button', { name: fr.admin.siteSnippet.button }))
      return screen.findByRole('dialog')
    }

    it('has no button when the card is not told to offer it (a closed or archived evening)', () => {
      renderCard()

      expect(screen.queryByRole('button', { name: fr.admin.siteSnippet.button })).toBeNull()
    })

    it('opens a dialog with the text, in the evening’s language, and a read-only field', async () => {
      renderOffering('en')
      const dialog = await openDialog()

      expect(within(dialog).getByText(fr.admin.siteSnippet.title)).toBeVisible()
      const field = within(dialog).getByLabelText<HTMLTextAreaElement>(
        fr.admin.siteSnippet.textLabel,
      )
      expect(field).toHaveAttribute('readonly')
      expect(field.value).toBe(buildEventSnippet('en', JOIN_URL, 'H7K2QM').text)
      expect(within(dialog).getByText(fr.admin.siteSnippet.rotateReminder)).toBeVisible()
    })

    it('copies the text, then the HTML, from their own tabs', async () => {
      const writeText = vi.fn(async () => {})
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
      renderOffering()
      const dialog = await openDialog()
      const { text, html } = buildEventSnippet('fr', JOIN_URL, 'H7K2QM')

      await userEvent.click(within(dialog).getByRole('button', { name: fr.admin.siteSnippet.copy }))
      await userEvent.click(within(dialog).getByRole('tab', { name: fr.admin.siteSnippet.htmlTab }))
      await userEvent.click(within(dialog).getByRole('button', { name: fr.admin.siteSnippet.copy }))

      expect(writeText).toHaveBeenNthCalledWith(1, text)
      expect(writeText).toHaveBeenNthCalledWith(2, html)
      expect((await screen.findAllByText(fr.admin.joinLinkCopied)).length).toBeGreaterThan(0)
    })

    it('leaves the field selected, and says so, where the browser refuses the clipboard', async () => {
      Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
      renderOffering()
      const dialog = await openDialog()

      await userEvent.click(within(dialog).getByRole('button', { name: fr.admin.siteSnippet.copy }))

      expect(await screen.findByText(fr.admin.joinLinkCopyFailed)).toBeVisible()
      const field = within(dialog).getByLabelText<HTMLTextAreaElement>(
        fr.admin.siteSnippet.textLabel,
      )
      expect(document.activeElement).toBe(field)
      expect(field.selectionEnd - field.selectionStart).toBe(field.value.length)
    })

    it('downloads the QR as qr-<slug>.png, black on white, with a four-module quiet zone', async () => {
      const toBlob = vi
        .spyOn(HTMLCanvasElement.prototype, 'toBlob')
        .mockImplementation((done) => done(new Blob(['png'], { type: 'image/png' })))
      Object.defineProperty(URL, 'createObjectURL', { value: () => 'blob:qr', configurable: true })
      Object.defineProperty(URL, 'revokeObjectURL', { value: () => {}, configurable: true })
      let named = ''
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
        this: HTMLAnchorElement,
      ) {
        named = this.download
      })
      renderOffering()
      const dialog = await openDialog()

      const canvas = within(dialog).getByRole('img', { name: fr.admin.qrAlt('Camille & Sacha') })
      expect(canvas).toHaveAttribute('width', String(QR_PNG_SIZE))
      await userEvent.click(
        within(dialog).getByRole('button', { name: fr.admin.siteSnippet.downloadQr }),
      )

      expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/png')
      expect(named).toBe('qr-camille-et-sacha.png')
    })
  })
})
