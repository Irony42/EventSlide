import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QRCodeSVG } from 'qrcode.react'
import { fr } from '../../../../lib/i18n/fr'
import { en } from '../../../../lib/i18n/en'
import { installLoadingFonts, removeFonts } from '../../../../testing/fakeFonts'
import { flushPromises } from '../../../../testing/flushPromises'
import { cardsMeasured, layOutCards } from '../../../../testing/cardLayout'
import { qrPatternOf } from '../../../../testing/qrPattern'
import {
  aGuestInviteHost,
  aGuestRsvpPage,
  aHousehold,
  anEventDto,
  fakeApi,
  renderWithProviders,
} from '../../../../testing/renderWithProviders'
import type { GuestInviteDto, HouseholdDto } from '../../../../lib/api/dto'
import { SHORT_MESSAGE_MAX } from '../../../../lib/invite/cardTexts'
import type * as PrintPhoto from '../../print/printPhoto'
import { PrintTab } from './PrintTab'
import { OutputHarness } from './outputHarness'

const prepare = vi.hoisted(() => vi.fn<(file: Blob) => Promise<string | null>>())
vi.mock('../../print/printPhoto', async (original) => ({
  ...(await original<typeof PrintPhoto>()),
  preparePrintPhoto: prepare,
}))

const JPEG = 'data:image/jpeg;base64,AAAA'
const PHOTO_KEY = 'eventslide.printPhoto.camille-et-sacha'

const text = fr.guestInvite.host
const URL_OF_INVITE = 'https://photos.example.test/i/7QX0M4TZ2KD9WB3H'

const readyInvite = (overrides: Partial<GuestInviteDto> = {}) => {
  const invite = aGuestInviteHost({ enabled: true, ...overrides })
  return { ...invite, url: invite.url ?? URL_OF_INVITE, startsAt: invite.startsAt ?? '' }
}

const renderTab = (overrides: Partial<GuestInviteDto> = {}, locale: 'fr' | 'en' = 'fr') =>
  renderWithProviders(
    <OutputHarness
      Output={PrintTab}
      event={anEventDto({ slug: 'camille-et-sacha', name: 'Camille & Sacha' })}
      invite={readyInvite(overrides)}
    />,
    { locale },
  )

const sheet = () => document.querySelector<HTMLElement>('[data-format]') as HTMLElement
/** One card per household: every sheet in the page, then those of the copy the paper takes. */
const householdSheets = () =>
  Array.from(document.querySelectorAll<HTMLElement>('[data-household-sheet]'))
const paperSheets = () =>
  householdSheets().filter((page) => page.closest('[data-print="sheet"]') !== null)
const plain = (sentence: string): string => sentence.replaceAll(String.fromCodePoint(0x00a0), ' ')
const KEY = 'eventslide.invite.camille-et-sacha'

afterEach(() => {
  vi.restoreAllMocks()
  removeFonts()
})

describe('PrintTab', () => {
  it('prints the QR of the invitation link, four to a sheet by default', () => {
    renderTab()

    expect(sheet()).toHaveAttribute('data-format', 'card')
    const qr = within(sheet()).getAllByRole('img', { name: /QR/ })
    expect(qr).toHaveLength(4)
    const { container, unmount } = render(
      <QRCodeSVG value={URL_OF_INVITE} level="M" marginSize={4} />,
    )
    const expected = qrPatternOf(container)
    unmount()
    expect(qrPatternOf(qr[0] as HTMLElement)).toBe(expected)
  })

  it('keeps a copy of the sheet for the paper beside the preview, with the same cards', () => {
    renderTab()

    const [preview, paper, ...others] = Array.from(document.querySelectorAll('[data-format]'))
    expect(others).toEqual([])
    expect(preview?.closest('[data-print="sheet"]')).toBeNull()
    expect(paper?.closest('[data-print="sheet"]')).not.toBeNull()
    expect(paper?.querySelectorAll('[data-print-card]')).toHaveLength(4)
    expect(paper?.textContent).toBe(preview?.textContent)
  })

  it('lays the previewed sheet out at the width of the paper, and shrinks it to the room', async () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, 0, 300, 200),
    )
    renderTab()
    const scaled = () => sheet().closest<HTMLElement>('[style*="scale"]') as HTMLElement

    const factor = () => Number(/scale\(([\d.]+)\)/.exec(scaled().style.transform)?.[1])

    // An A4 is 210 mm wide, 297 mm once turned for the A5.
    expect(parseFloat(scaled().style.width)).toBeCloseTo(793.7, 1)
    expect(factor()).toBeCloseTo(300 / 793.7, 4)

    await userEvent.click(screen.getByRole('radio', { name: text.printFormatA5 }))
    expect(parseFloat(scaled().style.width)).toBeCloseTo(1122.5, 1)
    expect(factor()).toBeCloseTo(300 / 1122.5, 4)
  })

  it('tells the host of a text with no room on the paper, not of one cut in the preview only', async () => {
    renderTab()
    const [preview, paper] = Array.from(document.querySelectorAll('[data-format]'))
    const word = () => screen.getByRole('textbox', { name: text.shortLabel })
    const tooLong = plain(text.degradedTooLong)

    // jsdom lays nothing out: the mark `useFitText` leaves on a text it cannot fit is set by hand, and read
    // at the next render.
    preview?.querySelector('[data-fit]')?.setAttribute('data-clipped', 'true')
    fireEvent.change(word(), { target: { value: 'Venez' } })
    await flushPromises()
    expect(screen.queryByText(tooLong)).toBeNull()

    paper?.querySelector('[data-fit]')?.setAttribute('data-clipped', 'true')
    fireEvent.change(word(), { target: { value: 'Venez tous' } })
    expect(await screen.findByText(tooLong)).toBeInTheDocument()
  })

  it('writes the day, the hours, the place and the address on the card, in the invitation’s zone', () => {
    renderTab()

    const card = sheet()
    expect(card).toHaveTextContent('Léa fête ses 40 ans')
    expect(card).toHaveTextContent('Samedi 11 décembre 2027')
    expect(card).toHaveTextContent('19 h – 2 h')
    expect(card).toHaveTextContent('La Guinguette du Port')
    expect(card).toHaveTextContent('12 quai de la Loire')
    expect(card).toHaveTextContent('44000 Nantes')
    expect(card).toHaveTextContent('photos.example.test/i/7QX0M4TZ2KD9WB3H')
  })

  it('reads the card in the language of the invitation, not the console’s', () => {
    renderTab({ language: 'en' }, 'fr')

    expect(sheet()).toHaveTextContent('Invitation')
    expect(sheet()).toHaveTextContent(
      en.guestInvite.card.link('photos.example.test/i/7QX0M4TZ2KD9WB3H'),
    )
    expect(sheet()).toHaveTextContent('Saturday')
  })

  it('falls back to the event’s name when the invitation has no title of its own', () => {
    renderTab({ title: null })

    expect(sheet()).toHaveTextContent('Camille & Sacha')
  })

  it('prints a word that fits as it is, with no line sending to the page', () => {
    renderTab({ message: 'Apéro à 19 h.' })

    expect(sheet()).toHaveTextContent('Apéro à 19 h.')
    expect(sheet()).not.toHaveTextContent(fr.guestInvite.card.more)
    expect(screen.getByText(text.shortAuto)).toBeInTheDocument()
  })

  it('cuts a long word at the card’s limit and says the rest is on the page', () => {
    const long = Array.from({ length: 60 }, (_, i) => `mot${i}`).join(' ')
    renderTab({ message: long })

    const field = screen.getByRole('textbox', { name: text.shortLabel })
    expect([...(field as HTMLTextAreaElement).value].length).toBeLessThanOrEqual(SHORT_MESSAGE_MAX)
    expect(sheet()).toHaveTextContent('…')
    expect(sheet()).toHaveTextContent(fr.guestInvite.card.more)
  })

  it('prints the host’s own short word once they write one, and keeps it on this device', async () => {
    const user = userEvent.setup()
    renderTab({ message: 'Un très long message. '.repeat(20) })

    const field = screen.getByRole('textbox', { name: text.shortLabel })
    await user.clear(field)
    await user.type(field, 'Venez nombreux')

    expect(sheet()).toHaveTextContent('Venez nombreux')
    expect(screen.queryByText(text.shortAuto)).not.toBeInTheDocument()
    expect(JSON.parse(window.localStorage.getItem(KEY) ?? '{}')).toEqual({
      short: 'Venez nombreux',
    })
  })

  it('prints no word at all when the host empties the field, instead of the automatic cut coming back', async () => {
    const user = userEvent.setup()
    renderTab({ message: 'Apéro à 19 h.' })

    await user.clear(screen.getByRole('textbox', { name: text.shortLabel }))

    expect(sheet()).not.toHaveTextContent('Apéro')
    expect(screen.getByRole('textbox', { name: text.shortLabel })).toHaveValue('')
  })

  it('offers the way back to the automatic word once the host has written their own, and only then', async () => {
    const user = userEvent.setup()
    renderTab({ message: 'Apéro à 19 h.' })
    expect(screen.queryByRole('button', { name: text.shortReset })).not.toBeInTheDocument()

    const field = screen.getByRole('textbox', { name: text.shortLabel })
    await user.clear(field)
    await user.type(field, 'Autre mot')
    await user.click(screen.getByRole('button', { name: text.shortReset }))

    expect(field).toHaveValue('Apéro à 19 h.')
    expect(screen.getByText(text.shortAuto)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: text.shortReset })).not.toBeInTheDocument()
    expect(JSON.parse(window.localStorage.getItem(KEY) ?? '{}')).toEqual({})
  })

  it('brings the word back after it was emptied', async () => {
    const user = userEvent.setup()
    renderTab({ message: 'Apéro à 19 h.' })
    await user.clear(screen.getByRole('textbox', { name: text.shortLabel }))

    await user.click(screen.getByRole('button', { name: text.shortReset }))

    expect(sheet()).toHaveTextContent('Apéro à 19 h.')
  })

  it('tells A5 is to be printed from a browser that turns the sheet', () => {
    renderTab()

    expect(screen.getByText((content) => content === plain(text.printA5Help))).toBeInTheDocument()
  })

  it('warns when the link is so long that the QR would print too small', () => {
    renderTab({ url: `${URL_OF_INVITE}/${'a'.repeat(900)}` })

    expect(screen.getByText(fr.admin.printKitLongLink)).toBeInTheDocument()
  })

  it('has no such warning for a link of the usual length', () => {
    renderTab()

    expect(screen.queryByText(fr.admin.printKitLongLink)).not.toBeInTheDocument()
  })

  it('counts the characters of the word out of 140', () => {
    renderTab({ message: 'Apéro à 19 h.' })

    expect(screen.getByText(text.shortCount(13, SHORT_MESSAGE_MAX))).toBeInTheDocument()
  })

  it('switches to A5, two to a sheet, and remembers it', async () => {
    const user = userEvent.setup()
    renderTab()

    await user.click(screen.getByRole('radio', { name: text.printFormatA5 }))

    expect(sheet()).toHaveAttribute('data-format', 'a5')
    expect(within(sheet()).getAllByRole('img', { name: /QR/ })).toHaveLength(2)
    expect(JSON.parse(window.localStorage.getItem(KEY) ?? '{}')).toEqual({ format: 'a5' })
  })

  it('starts from the format and the colour kept for this event', () => {
    window.localStorage.setItem(KEY, JSON.stringify({ format: 'a5', colour: '#2a9d8f' }))
    renderTab()

    expect(sheet()).toHaveAttribute('data-format', 'a5')
    expect(screen.getByRole('radio', { name: text.printFormatA5 })).toBeChecked()
  })

  it('picks a colour among the swatches and goes back to the event’s', async () => {
    const user = userEvent.setup()
    renderTab()
    const event = screen.getByRole('radio', { name: fr.admin.printKitColourEvent })
    expect(event).toBeChecked()

    await user.click(
      screen.getAllByRole('radio', { name: fr.admin.printSwatchNames.coral })[0] as HTMLElement,
    )
    expect(JSON.parse(window.localStorage.getItem(KEY) ?? '{}').colour).toMatch(/^#[0-9a-f]{6}$/)

    await user.click(event)
    expect(JSON.parse(window.localStorage.getItem(KEY) ?? '{}')).toEqual({})
  })

  it('warns that the address is printed, and prints on demand', async () => {
    const user = userEvent.setup()
    const print = vi.fn()
    vi.stubGlobal('print', print)
    renderTab()

    expect(screen.getByText((content) => content === plain(text.printHelp))).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: text.printButton }))

    expect(print).toHaveBeenCalledTimes(1)
    vi.unstubAllGlobals()
  })

  it('waits for the faces of the card before it prints: a stand-in face would cut its texts', async () => {
    const user = userEvent.setup()
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined)
    const fonts = installLoadingFonts()
    renderTab()

    await user.click(screen.getByRole('button', { name: text.printButton }))
    await flushPromises()
    expect(print).not.toHaveBeenCalled()

    act(() => fonts.arrive())
    await waitFor(() => expect(print).toHaveBeenCalledTimes(1))
  })

  it('has no line for a place or an address the host did not give', () => {
    renderTab({ venueName: null, address: null, message: null })

    expect(sheet()).not.toHaveTextContent('Guinguette')
    expect(sheet()).not.toHaveTextContent('quai de la Loire')
  })

  it('offers the six designs that have an invitation layout, Essentiel first and chosen', () => {
    renderTab()

    const designs = screen.getAllByRole('radio', {
      name: /^(Essentiel|Ticket de caisse|Souvenir|Billet|Carte d’embarquement|Guirlande)$/,
    })
    expect(designs.map((d) => d.getAttribute('value'))).toEqual([
      'essentiel',
      'ticket',
      'souvenir',
      'billet',
      'embarquement',
      'guirlande',
    ])
    expect(designs[0]).toBeChecked()
    expect(screen.queryByRole('radio', { name: 'Classique' })).not.toBeInTheDocument()
    expect(sheet().querySelector('[data-print-card]')).toHaveAttribute(
      'data-print-card',
      'essentiel',
    )
  })

  it('draws the chosen design on the sheet, keeps it, and the QR still leads to the invitation', async () => {
    const user = userEvent.setup()
    renderTab()

    await user.click(screen.getByRole('radio', { name: 'Billet' }))

    expect(sheet().querySelector('[data-print-card]')).toHaveAttribute('data-print-card', 'billet')
    expect(JSON.parse(window.localStorage.getItem(KEY) ?? '{}')).toEqual({ design: 'billet' })
    const { container, unmount } = render(
      <QRCodeSVG value={URL_OF_INVITE} level="M" marginSize={4} />,
    )
    const expected = qrPatternOf(container)
    unmount()
    expect(qrPatternOf(within(sheet()).getAllByRole('img', { name: /QR/ })[0] as HTMLElement)).toBe(
      expected,
    )
  })

  it('has the day, the hours, the place, the address and the link on every design', async () => {
    const user = userEvent.setup()
    renderTab()

    for (const name of [
      'Ticket de caisse',
      'Souvenir',
      'Billet',
      'Carte d’embarquement',
      'Guirlande',
      'Essentiel',
    ]) {
      await user.click(screen.getByRole('radio', { name }))
      const card = sheet().querySelector('[data-print-card]') as HTMLElement
      expect(card, name).toHaveTextContent('19 h')
      expect(card, name).toHaveTextContent('La Guinguette du Port')
      expect(card, name).toHaveTextContent('12 quai de la Loire')
      expect(card, name).toHaveTextContent('photos.example.test/i/7QX0M4TZ2KD9WB3H')
    }
  })

  it('asks for a photograph only for a design that prints one', async () => {
    const user = userEvent.setup()
    renderTab()
    expect(screen.queryByTestId('print-photo-input')).not.toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: 'Guirlande' }))

    expect(screen.getByTestId('print-photo-input')).toBeInTheDocument()
    expect(screen.getByText((content) => content === plain(text.photoHint))).toBeInTheDocument()
  })

  it('puts the kept photograph on the card, and takes it off on demand', async () => {
    const user = userEvent.setup()
    window.localStorage.setItem(KEY, JSON.stringify({ design: 'billet' }))
    window.localStorage.setItem(PHOTO_KEY, JPEG)
    renderTab()
    expect(sheet().querySelector('img[src^="data:image/jpeg"]')).not.toBeNull()

    await user.click(screen.getByRole('button', { name: fr.admin.printKitPhotoRemove }))

    expect(sheet().querySelector('img[src^="data:image/jpeg"]')).toBeNull()
    expect(JSON.parse(window.localStorage.getItem(KEY) ?? '{}')).toEqual({ design: 'billet' })
    expect(window.localStorage.getItem(PHOTO_KEY)).toBeNull()
  })

  it('shares the photograph with the table cards: the kit’s key holds it, the invitation’s does not', async () => {
    const user = userEvent.setup()
    prepare.mockResolvedValue(JPEG)
    renderTab()
    await user.click(screen.getByRole('radio', { name: 'Billet' }))

    fireEvent.change(screen.getByTestId('print-photo-input'), {
      target: { files: [new File(['x'], 'photo.jpg', { type: 'image/jpeg' })] },
    })

    await vi.waitFor(() => expect(window.localStorage.getItem(PHOTO_KEY)).toBe(JPEG))
    expect(window.localStorage.getItem(KEY)).not.toContain('data:image')
    expect(screen.queryByText(fr.guestInvite.host.photoNotKept)).not.toBeInTheDocument()
  })

  it('tells the host when the photograph could not be kept on the device, and still shows it', async () => {
    const user = userEvent.setup()
    prepare.mockResolvedValue(JPEG)
    const real = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if (key === PHOTO_KEY) throw new Error('quota')
      real.call(this, key, value)
    })
    renderTab()
    await user.click(screen.getByRole('radio', { name: 'Billet' }))

    fireEvent.change(screen.getByTestId('print-photo-input'), {
      target: { files: [new File(['x'], 'photo.jpg', { type: 'image/jpeg' })] },
    })

    expect(await screen.findByText((c) => c === plain(text.photoNotKept))).toBeInTheDocument()
    expect(sheet().querySelector('img[src^="data:image/jpeg"]')).not.toBeNull()
  })

  it('writes the framing of the photograph once the slider rests, not at every step', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      window.localStorage.setItem(PHOTO_KEY, JPEG)
      window.localStorage.setItem(KEY, JSON.stringify({ design: 'billet' }))
      renderTab()
      const slider = screen.getAllByRole('slider')[0] as HTMLInputElement
      const write = vi.spyOn(Storage.prototype, 'setItem')

      fireEvent.change(slider, { target: { value: '10' } })
      fireEvent.change(slider, { target: { value: '20' } })
      fireEvent.change(slider, { target: { value: '30' } })

      expect(write).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(400)
      expect(write).toHaveBeenCalledTimes(1)
      expect(JSON.parse(window.localStorage.getItem(KEY) ?? '{}')).toMatchObject({ focusX: 30 })
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not lose the framing when the page is left before the slider rests', () => {
    window.localStorage.setItem(PHOTO_KEY, JPEG)
    window.localStorage.setItem(KEY, JSON.stringify({ design: 'billet' }))
    const { unmount } = renderTab()
    fireEvent.change(screen.getAllByRole('slider')[0] as HTMLInputElement, {
      target: { value: '42' },
    })

    unmount()

    expect(JSON.parse(window.localStorage.getItem(KEY) ?? '{}')).toMatchObject({ focusX: 42 })
  })

  it('tells a design that is heavy on ink', async () => {
    const user = userEvent.setup()
    renderTab()
    expect(screen.queryByText(fr.admin.printKitInkHeavy)).not.toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: 'Souvenir' }))

    expect(screen.getByText(fr.admin.printKitInkHeavy)).toBeInTheDocument()
  })
})

describe('PrintTab: one card per household (spec 30, lot 3)', () => {
  const martin = aHousehold({ id: 'h-1', name: 'Famille Martin', token: 'AAAAAAAAAAAAAAAA' })
  const durand = aHousehold({ id: 'h-2', name: 'Les Durand', token: 'BBBBBBBBBBBBBBBB' })
  const roux = aHousehold({ id: 'h-3', name: 'Roux', token: 'CCCCCCCCCCCCCCCC' })

  const renderWith = (households: readonly HouseholdDto[]) =>
    renderWithProviders(
      <OutputHarness
        Output={PrintTab}
        event={anEventDto({ slug: 'camille-et-sacha', name: 'Camille & Sacha' })}
        invite={readyInvite()}
      />,
      { api: fakeApi({ households: vi.fn(async () => ({ households })) }) },
    )

  const qrOf = (value: string): string => {
    const { container, unmount } = render(<QRCodeSVG value={value} level="M" marginSize={4} />)
    const pattern = qrPatternOf(container)
    unmount()
    return pattern
  }

  it('offers nothing while the host listed no household, and keeps four identical cards', async () => {
    renderWith([])

    expect(within(sheet()).getAllByRole('img', { name: /QR/ })).toHaveLength(4)
    expect(screen.queryByLabelText(text.printPerHousehold)).not.toBeInTheDocument()
  })

  it('prints a card for each household with its name and its own link in the QR, the secret only in the code', async () => {
    const user = userEvent.setup()
    renderWith([martin, durand, roux])
    await user.click(await screen.findByLabelText(text.printPerHousehold))

    const sheets = paperSheets()
    expect(sheets).toHaveLength(1)
    const codes = sheets[0]?.querySelectorAll('div[role="img"]') ?? []
    expect(codes).toHaveLength(3)
    expect(qrPatternOf(codes[0] as HTMLElement)).toBe(qrOf(`${URL_OF_INVITE}#f=AAAAAAAAAAAAAAAA`))
    expect(qrPatternOf(codes[1] as HTMLElement)).toBe(qrOf(`${URL_OF_INVITE}#f=BBBBBBBBBBBBBBBB`))
    expect(qrPatternOf(codes[2] as HTMLElement)).toBe(qrOf(`${URL_OF_INVITE}#f=CCCCCCCCCCCCCCCC`))
    for (const name of ['Famille Martin', 'Les Durand', 'Roux']) {
      expect(within(sheets[0] as HTMLElement).getByText(name)).toBeInTheDocument()
    }
    // The secret is not printed as text anywhere on the sheet.
    expect(sheets[0]?.textContent).not.toContain('AAAAAAAAAAAAAAAA')
    expect(sheets[0]?.textContent).not.toContain('#f=')
  })

  const many = (count: number) =>
    Array.from({ length: count }, (_, i) =>
      aHousehold({ id: `h-${i}`, name: `Foyer ${i}`, token: `T${String(i).padStart(15, '0')}` }),
    )
  const cardsOf = (sheets: readonly HTMLElement[]) =>
    sheets.map((page) => page.querySelectorAll('[data-print-card]').length)
  const sheetsNow = () => cardsOf(paperSheets())
  /** The preview the host sees: one sheet, printing or not. */
  const previewNow = () =>
    cardsOf(householdSheets().filter((page) => page.closest('[data-print="sheet"]') === null))
  const goPrinting = () => act(() => void window.dispatchEvent(new Event('beforeprint')))
  const endPrinting = () => act(() => void window.dispatchEvent(new Event('afterprint')))

  it('shows only the first sheet, and builds every sheet, four to a sheet, while printing', async () => {
    const user = userEvent.setup()
    renderWith(many(9))
    await user.click(await screen.findByLabelText(text.printPerHousehold))

    expect(sheetsNow()).toEqual([4])
    expect(screen.getByText(text.printPerHouseholdHint(9, 3))).toBeInTheDocument()

    goPrinting()
    expect(sheetsNow()).toEqual([4, 4, 1])
    expect(previewNow()).toEqual([4])
    endPrinting()
    expect(sheetsNow()).toEqual([4])

    await user.click(screen.getByRole('radio', { name: text.printFormatA5 }))
    // Nine names as wide as one another: the third is laid out too, for the paper's copy to be measured.
    expect(sheetsNow()).toEqual([2, 1])
    expect(previewNow()).toEqual([2])
    goPrinting()
    expect(sheetsNow()).toEqual([2, 2, 2, 2, 1])
    expect(screen.getByText(text.printPerHouseholdHint(9, 5))).toBeInTheDocument()
  })

  it('does not build the other sheets while the host types: of a list of 500, the first sheet and the widest names', async () => {
    const user = userEvent.setup()
    renderWith(many(500))
    await user.click(await screen.findByLabelText(text.printPerHousehold))

    await user.type(screen.getByRole('textbox', { name: text.shortLabel }), ' et voilà')

    // « Foyer 100 » and two others, the widest names, are laid out for the paper's copy to be measured whole.
    expect(sheetsNow()).toEqual([4, 3])
    expect(previewNow()).toEqual([4])
    goPrinting()
    expect(sheetsNow()).toHaveLength(125)
    expect(previewNow()).toEqual([4])
  })

  it('fits the sheets built for printing like the first one: they are laid out, measurable, when they appear', async () => {
    const user = userEvent.setup()
    renderWith(many(6))
    await user.click(await screen.findByLabelText(text.printPerHousehold))

    goPrinting()

    const pages = paperSheets()
    expect(pages).toHaveLength(2)
    // None is hidden from the layout: a sheet at `display: none` has no width and the fit skips it.
    for (const page of pages) expect(getComputedStyle(page).display).not.toBe('none')
  })

  it('warns that each card holds a link to give to that household only, and says the preview shows the first sheet', async () => {
    const user = userEvent.setup()
    renderWith([martin])
    await user.click(await screen.findByLabelText(text.printPerHousehold))

    expect(screen.getByText(plain(text.printPerHouseholdPrivacy))).toBeInTheDocument()
    expect(screen.getByText(plain(text.printPerHouseholdPreview))).toBeInTheDocument()
  })

  it('goes back to the same card repeated when the option is unticked', async () => {
    const user = userEvent.setup()
    renderWith([martin, durand])
    const box = await screen.findByLabelText(text.printPerHousehold)
    await user.click(box)
    expect(paperSheets()).toHaveLength(1)

    await user.click(box)

    expect(householdSheets()).toHaveLength(0)
    expect(within(sheet()).getAllByRole('img', { name: /QR/ })).toHaveLength(4)
  })

  it('cuts a very long household name for the card, never squeezing it', async () => {
    const user = userEvent.setup()
    renderWith([
      aHousehold({ id: 'h-long', name: 'Famille '.repeat(12).trim(), token: 'DDDDDDDDDDDDDDDD' }),
    ])
    await user.click(await screen.findByLabelText(text.printPerHousehold))

    const card = document.querySelector<HTMLElement>('[data-household-sheet]') as HTMLElement
    expect(card.textContent).toContain('…')
  })
})

describe('PrintTab: the list of households is read again, and says when it cannot be', () => {
  const martin = aHousehold({ id: 'h-1', name: 'Famille Martin', token: 'AAAAAAAAAAAAAAAA' })
  const durand = aHousehold({ id: 'h-2', name: 'Les Durand', token: 'BBBBBBBBBBBBBBBB' })

  const renderApi = (households: () => Promise<{ households: HouseholdDto[] }>) =>
    renderWithProviders(
      <OutputHarness
        Output={PrintTab}
        event={anEventDto({ slug: 'camille-et-sacha', name: 'Camille & Sacha' })}
        invite={readyInvite()}
      />,
      { api: fakeApi({ households }) },
    )

  it('reads the list again right before printing, and prints the sheets built from that answer', async () => {
    const user = userEvent.setup()
    const households = vi
      .fn()
      .mockResolvedValueOnce({ households: [martin] })
      .mockResolvedValue({ households: [martin, durand] })
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined)
    renderApi(households)
    await user.click(await screen.findByLabelText(text.printPerHousehold))

    await user.click(screen.getByRole('button', { name: text.printButton }))

    await waitFor(() => expect(print).toHaveBeenCalledTimes(1))
    expect(households).toHaveBeenCalledTimes(2)
    // The household added meanwhile is on the sheet the dialog was opened on.
    expect(
      within(document.querySelector('[data-household-sheet]') as HTMLElement).getAllByRole('img', {
        name: /QR/,
      }),
    ).toHaveLength(2)
  })

  it('does not re-read the list to print the repeated card, and prints at once', async () => {
    const user = userEvent.setup()
    const households = vi.fn(async () => ({ households: [martin] }))
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined)
    renderApi(households)
    await screen.findByLabelText(text.printPerHousehold)
    const reads = households.mock.calls.length

    await user.click(screen.getByRole('button', { name: text.printButton }))

    expect(print).toHaveBeenCalledTimes(1)
    expect(households).toHaveBeenCalledTimes(reads)
  })

  it('prints nothing, and says so, when the list cannot be read again', async () => {
    const user = userEvent.setup()
    const households = vi
      .fn()
      .mockResolvedValueOnce({ households: [martin] })
      .mockRejectedValue(new Error('offline'))
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined)
    renderApi(households)
    await user.click(await screen.findByLabelText(text.printPerHousehold))

    await user.click(screen.getByRole('button', { name: text.printButton }))

    expect(await screen.findByRole('alert')).toHaveTextContent(plain(text.printPerHouseholdStale))
    expect(print).not.toHaveBeenCalled()
  })

  it('says the list could not be read, with a retry, instead of silently hiding the option', async () => {
    const user = userEvent.setup()
    const households = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ households: [martin] })
    renderApi(households)

    expect(await screen.findByText(new RegExp(text.printPerHouseholdFailed))).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: fr.rsvp.households.retry }))

    expect(await screen.findByLabelText(text.printPerHousehold)).toBeInTheDocument()
  })

  it('reads the list again when the tab comes back', async () => {
    const households = vi.fn(async () => ({ households: [martin] }))
    renderApi(households)
    await screen.findByLabelText(text.printPerHousehold)
    const reads = households.mock.calls.length

    act(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    })

    await waitFor(() => expect(households.mock.calls.length).toBeGreaterThan(reads))
  })

  it('names each QR by its household and never by its link, puts the option in a fieldset and keeps the warning out of a live region', async () => {
    const user = userEvent.setup()
    renderApi(vi.fn(async () => ({ households: [martin, durand] })))
    const box = await screen.findByLabelText(text.printPerHousehold)
    expect(box.closest('fieldset')).not.toBeNull()
    expect(screen.getByRole('group', { name: text.printPerHouseholdLegend })).toBeInTheDocument()
    await user.click(box)

    expect(
      screen.getByRole('img', { name: text.printHouseholdQrAlt('Famille Martin') }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('img', { name: text.printHouseholdQrAlt('Les Durand') }),
    ).toBeInTheDocument()
    for (const code of screen.getAllByRole('img', { name: /QR/ })) {
      expect(code.getAttribute('aria-label')).not.toMatch(/AAAA|BBBB|#f=|http/)
    }
    const warning = screen.getByText(plain(text.printPerHouseholdPrivacy))
    expect(warning.closest('[role="status"], [role="alert"], [aria-live]')).toBeNull()
  })
})

describe('PrintTab: what the card gives up, and for whom', () => {
  const BALL = { id: 'aaaaaaaa', label: 'Bal', time: '23:00' }
  const DINNER = { id: 'bbbbbbbb', label: 'Gâteau-surprise de Marie-Claire', time: '21:00' }
  const page = aGuestRsvpPage()
  const rsvp = { ...page, form: { ...page.form, moments: [DINNER, BALL] } }
  const programmeGone = plain(text.degradedProgramme)
  const noRoom = plain(text.degradedTooLong)

  let removeFonts = () => {}
  const layOut = (cut: Parameters<typeof layOutCards>[0]) => {
    removeFonts = layOutCards(cut)
  }
  afterEach(() => removeFonts())
  const longProgramme = (words: string) => words.includes('Gâteau-surprise')

  const tab = (title: string, households: readonly HouseholdDto[] = []) => ({
    ui: (
      <OutputHarness
        Output={PrintTab}
        event={anEventDto({ slug: 'camille-et-sacha', name: 'Camille & Sacha' })}
        invite={readyInvite({ title, message: 'Venez.' })}
        rsvp={rsvp}
      />
    ),
    api: fakeApi({ households: vi.fn(async () => ({ households })) }),
  })
  const wear = (design: string) =>
    window.localStorage.setItem(KEY, JSON.stringify({ design, programme: true }))

  /** Four households invited to the ball only, on the first sheet; then the ones of the test. */
  const guests = (...later: readonly HouseholdDto[]) => [
    ...Array.from({ length: 4 }, (_, i) =>
      aHousehold({ id: `h-${i}`, name: `Foyer ${i}`, token: `A${i}`, moments: [BALL.id] }),
    ),
    ...later,
  ]
  const atTheDinner = aHousehold({ id: 'h-late', name: 'Les Roux', token: 'B0' })

  it('gives the programme up, and says so, when only a household of a later sheet has no room for it', async () => {
    const user = userEvent.setup()
    wear('bocal')
    layOut(longProgramme)
    const { ui, api } = tab('Léa', guests(atTheDinner))
    renderWithProviders(ui, { api })
    await user.click(await screen.findByLabelText(text.printPerHousehold))
    // A new word on the card: everything is measured again, this time with one card per household.
    fireEvent.change(screen.getByRole('textbox', { name: text.shortLabel }), {
      target: { value: 'Venez tous.' },
    })

    expect(await screen.findByText(programmeGone)).toBeInTheDocument()
    act(() => void window.dispatchEvent(new Event('beforeprint')))
    expect(paperSheets()).toHaveLength(2)
    for (const printed of paperSheets()) {
      expect(printed).not.toHaveTextContent('Gâteau-surprise')
      expect(printed.querySelector('[data-clipped]')).toBeNull()
    }
  })

  it('keeps the programme of every household when all of them have room for it', async () => {
    const user = userEvent.setup()
    wear('bocal')
    layOut(() => false)
    const { ui, api } = tab('Léa', guests(atTheDinner))
    renderWithProviders(ui, { api })
    await user.click(await screen.findByLabelText(text.printPerHousehold))
    await cardsMeasured()

    act(() => void window.dispatchEvent(new Event('beforeprint')))
    expect(paperSheets()[0]).toHaveTextContent('Bal')
    expect(paperSheets()[1]).toHaveTextContent('Gâteau-surprise')
    expect(screen.queryByText(programmeGone)).toBeNull()
  })

  it('judges the list read again right before printing, before the dialog opens', async () => {
    const user = userEvent.setup()
    wear('bocal')
    layOut(longProgramme)
    const { ui } = tab('Léa')
    const households = vi
      .fn()
      .mockResolvedValueOnce({ households: guests() })
      .mockResolvedValue({ households: guests(atTheDinner) })
    let printed: string | null = null
    vi.spyOn(window, 'print').mockImplementation(() => {
      printed = document.querySelector('[data-print="sheet"]')?.textContent ?? null
    })
    renderWithProviders(ui, { api: fakeApi({ households }) })
    await user.click(await screen.findByLabelText(text.printPerHousehold))
    await cardsMeasured()
    expect(screen.queryByText(programmeGone)).toBeNull()
    expect(paperSheets()[0]).toHaveTextContent('Bal')

    await user.click(screen.getByRole('button', { name: text.printButton }))

    await waitFor(() => expect(printed).not.toBeNull())
    expect(printed).toContain('Les Roux')
    expect(printed).not.toContain('Gâteau-surprise')
    expect(screen.getByText(programmeGone)).toBeInTheDocument()
  })

  it('gives the programme back once that household is invited to less, in a list of the same households', async () => {
    const user = userEvent.setup()
    wear('bocal')
    layOut(longProgramme)
    const { ui } = tab('Léa')
    const households = vi
      .fn()
      .mockResolvedValueOnce({ households: guests(atTheDinner) })
      .mockResolvedValue({ households: guests({ ...atTheDinner, moments: [BALL.id] }) })
    renderWithProviders(ui, { api: fakeApi({ households }) })
    await user.click(await screen.findByLabelText(text.printPerHousehold))
    await flushPromises()
    expect(await screen.findByText(programmeGone)).toBeInTheDocument()

    act(() => void document.dispatchEvent(new Event('visibilitychange')))

    await waitFor(() => expect(screen.queryByText(programmeGone)).toBeNull())
    expect(paperSheets()[0]).toHaveTextContent('Bal')
  })

  it('gives the programme back once the household that had no room for it has left the list', async () => {
    const user = userEvent.setup()
    wear('bocal')
    layOut(longProgramme)
    const { ui } = tab('Léa')
    const households = vi
      .fn()
      .mockResolvedValueOnce({ households: guests(atTheDinner) })
      .mockResolvedValue({ households: guests() })
    renderWithProviders(ui, { api: fakeApi({ households }) })
    await user.click(await screen.findByLabelText(text.printPerHousehold))
    await flushPromises()
    expect(await screen.findByText(programmeGone)).toBeInTheDocument()

    // The host took it off the list in another tab, and comes back to this one.
    act(() => void document.dispatchEvent(new Event('visibilitychange')))

    await waitFor(() => expect(screen.queryByText(programmeGone)).toBeNull())
    expect(paperSheets()[0]).toHaveTextContent('Bal')
  })

  it('names the household whose name has no room, on whatever sheet, and gives nothing up for it', async () => {
    const user = userEvent.setup()
    wear('seyes')
    const long = 'FAMILLE MONTMORENCY-CASTELNAU-VIEUX'
    layOut((words) => words.includes(long))
    const { ui, api } = tab(
      'Léa',
      guests(atTheDinner, aHousehold({ id: 'h-long', name: long, token: 'B1' })),
    )
    renderWithProviders(ui, { api })
    await user.click(await screen.findByLabelText(text.printPerHousehold))

    expect(await screen.findByText(plain(text.degradedHousehold(long)))).toBeInTheDocument()
    expect(screen.queryByText(programmeGone)).toBeNull()
    expect(screen.queryByText(noRoom)).toBeNull()
  })

  it('gives the Carnet de bal its programme back, whatever the design worn before gave up', async () => {
    const user = userEvent.setup()
    wear('bocal')
    layOut((words, card) => card.dataset['printCard'] === 'bocal' && longProgramme(words))
    const { ui, api } = tab('Léa')
    renderWithProviders(ui, { api })
    expect(await screen.findByText(programmeGone)).toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: fr.admin.printDesignNames.carnet }))
    await cardsMeasured()

    expect(sheet()).toHaveTextContent('Gâteau-surprise')
    expect(screen.queryByText(programmeGone)).toBeNull()
  })

  it('takes back « no room » once the host has shortened the title', async () => {
    wear('seyes')
    layOut((words) => words.includes('Un titre sans fin'))
    const { ui, api } = tab('Un titre sans fin')
    const { rerender } = renderWithProviders(ui, { api })
    expect(await screen.findByText(new RegExp(noRoom))).toBeInTheDocument()

    rerender(tab('Léa').ui)

    await cardsMeasured()
    expect(screen.queryByText(new RegExp(noRoom))).toBeNull()
    expect(sheet()).toHaveTextContent('Gâteau-surprise')
  })
})
