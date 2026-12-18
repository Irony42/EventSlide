import { describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { PrintCard, type PrintCardInvitation, type PrintCardTexts } from './PrintCard'
import type { PrintSurface } from './PrintCard'
import { renderWithProviders } from '../../../testing/renderWithProviders'
import { auditFit } from '../../../testing/fitAudit'
import type { Locale } from '../../../lib/i18n/locale'

const TEXTS: PrintCardTexts = {
  title: 'Les 40 ans de Léa',
  tagline: null,
  note: null,
  date: null,
  table: null,
}

const INVITATION: PrintCardInvitation = {
  eyebrow: 'Invitation',
  day: 'samedi 13 mars 2027',
  dayShort: '13 mars 2027',
  dayLong: 'samedi 13 mars',
  dayMonth: '13 mars',
  moreLabel: 'La suite sur la page.',
  hours: '20 h',
  venue: 'chez Léa',
  address: '4 rue des Lilas, Lyon',
  message: 'Apportez un plat, on fournit les verres.',
  more: null,
  link: 'Infos et mur photo : app.example.test/i/ABC',
  year: '2027',
  moments: [],
  dress: null,
  circled: null,
  stamp: 'venez',
  eco: false,
  collar: 'line',
  reply: '27 février',
  replyOn: true,
  short: false,
}

const MOMENTS = [
  { when: '20 h', label: 'Premiers verres' },
  { when: '21 h', label: 'Le dîner' },
]

const draw = (
  invitation: PrintCardInvitation = INVITATION,
  options: {
    readonly surface?: PrintSurface
    readonly texts?: PrintCardTexts
    readonly forHousehold?: string
    readonly locale?: Locale
    readonly photoUrl?: string | null
  } = {},
) =>
  renderWithProviders(
    <PrintCard
      design="roneo"
      invitation={invitation}
      surface={options.surface ?? 'paper'}
      qr={<svg role="img" aria-label="QR" />}
      focusX={50}
      focusY={50}
      texts={options.texts ?? TEXTS}
      steps={false}
      photoUrl={options.photoUrl ?? null}
      joinCode=""
      address={null}
      {...(options.forHousehold === undefined ? {} : { forHousehold: options.forHousehold })}
    />,
    options.locale === undefined ? {} : { locale: options.locale },
  )

const cardOf = (container: HTMLElement): HTMLElement =>
  container.querySelector('[data-print-card]') as HTMLElement
const textOf = (container: HTMLElement): string =>
  (cardOf(container).textContent ?? '').replaceAll(' ', ' ')
const PHOTO = 'data:image/png;base64,AA'

describe('Ronéo', () => {
  it.each(['paper', 'square', 'story'] as const)(
    'puts every text of the %s composition in a box that fits it and watches it',
    (surface) => {
      const { container } = draw(INVITATION, { surface })
      expect(cardOf(container).getAttribute('data-print-card')).toBe('roneo')
      expect(auditFit(cardOf(container))).toEqual([])
    },
  )

  it.each(['paper', 'square', 'story'] as const)(
    'watches the texts of the %s composition with a photo and a programme too',
    (surface) => {
      const withPhoto = draw(INVITATION, { surface, photoUrl: PHOTO })
      expect(auditFit(cardOf(withPhoto.container))).toEqual([])
      withPhoto.unmount()
      const withProgramme = draw(
        { ...INVITATION, moments: MOMENTS, dress: 'chemise à fleurs' },
        { surface, photoUrl: PHOTO },
      )
      expect(auditFit(cardOf(withProgramme.container))).toEqual([])
    },
  )

  it('prints the date, the place, the address, the word and the link', () => {
    const text = textOf(draw().container)
    for (const part of [
      'Les 40 ans de Léa',
      'Samedi 13 mars, 20 h',
      'chez Léa, 4 rue des Lilas, Lyon',
      'Apportez un plat',
      'Répondre : app.example.test/i/ABC',
    ]) {
      expect(text).toContain(part)
    }
  })

  it('writes the stamp as « Venez nombreux » by default and « Gratuit » when the host chose it', () => {
    const venez = draw()
    expect(textOf(venez.container)).toContain('Venez nombreux')
    venez.unmount()
    const free = draw({ ...INVITATION, stamp: 'gratuit' })
    expect(textOf(free.container)).toContain('Gratuit')
    expect(textOf(free.container)).not.toContain('Venez nombreux')
  })

  it('stamps « À noter » on a save-the-date, whatever the host chose', () => {
    const { container } = draw({ ...INVITATION, short: true, stamp: 'gratuit' })
    expect(textOf(container)).toContain('À noter')
    expect(textOf(container)).not.toContain('Gratuit')
  })

  it('leaves the place, the address and the tenue out of a save-the-date', () => {
    const { container } = draw({ ...INVITATION, short: true, dress: 'chic' })
    const text = textOf(container)
    expect(text).not.toContain('chez Léa')
    expect(text).not.toContain('Tenue')
    expect(text).toContain('Samedi 13 mars 2027')
  })

  it('frames the stamp as an ornament that holds its text box', () => {
    const { container } = draw()
    const stamp = [...container.querySelectorAll('[data-ornament]')].find((node) =>
      node.textContent?.includes('Venez nombreux'),
    )
    expect(stamp?.querySelector('[data-text]')).not.toBeNull()
  })

  it('takes the QR on paper, and writes the link instead on an image', () => {
    const paper = draw()
    expect(screen.getByRole('img', { name: 'QR' })).toBeInTheDocument()
    paper.unmount()
    const square = draw(INVITATION, { surface: 'square' })
    expect(square.container.querySelector('svg[aria-label="QR"]')).toBeNull()
    expect(textOf(square.container)).toContain('app.example.test/i/ABC')
  })

  it('says « Détails » rather than « Répondre » when replies are off', () => {
    const { container } = draw({ ...INVITATION, replyOn: false, reply: null }, { surface: 'story' })
    expect(textOf(container)).toContain('Détails')
    expect(textOf(container)).not.toContain('Répondre')
  })

  it('lists the programme, and hides the paper’s photograph while it is printed', () => {
    const { container } = draw({ ...INVITATION, moments: MOMENTS }, { photoUrl: PHOTO })
    const text = textOf(container)
    expect(text).toContain('Au programme')
    expect(text).toContain('Premiers verres')
    expect(container.querySelector('img')).toBeNull()
  })

  it('hides the square’s photograph under a programme, and keeps the story’s', () => {
    const square = draw({ ...INVITATION, moments: MOMENTS }, { surface: 'square', photoUrl: PHOTO })
    expect(square.container.querySelector('img')).toBeNull()
    square.unmount()
    const story = draw({ ...INVITATION, moments: MOMENTS }, { surface: 'story', photoUrl: PHOTO })
    expect(story.container.querySelector('img')).not.toBeNull()
  })

  it('prints no link line on paper under a programme: the QR is there', () => {
    const { container } = draw({ ...INVITATION, moments: MOMENTS })
    expect(textOf(container)).not.toContain('Répondre')
  })

  it('shows the photograph when there is no programme, as its plain grey self until the duotone is made', () => {
    const { container } = draw(INVITATION, { photoUrl: PHOTO })
    const image = container.querySelector('img')
    expect(image).not.toBeNull()
    expect(image?.getAttribute('src')).toBe(PHOTO)
    expect(image?.parentElement?.hasAttribute('data-ornament')).toBe(true)
  })

  it('prints the « tenue » line only when the card carries one', () => {
    const without = draw()
    expect(textOf(without.container)).not.toContain('Tenue')
    without.unmount()
    const withDress = draw({ ...INVITATION, dress: 'chemise à fleurs' })
    expect(textOf(withDress.container)).toMatch(/Tenue\s*: chemise à fleurs/)
  })

  it('places the household’s name above the stamp as a text that is watched', () => {
    const { container } = draw(INVITATION, { forHousehold: 'Famille Okafor-Lefèvre' })
    const households = container.querySelectorAll('[data-household-name]')
    expect(households).toHaveLength(1)
    expect(households[0]?.hasAttribute('data-text')).toBe(true)
    expect(households[0]?.textContent?.replaceAll(' ', ' ')).toBe('Pour : Famille Okafor-Lefèvre')
    expect(auditFit(cardOf(container))).toEqual([])
  })

  it('keeps a compound name in one piece', () => {
    const { container } = draw(
      { ...INVITATION, address: '12 rue de la Mairie, Saint-Aubin' },
      { texts: { ...TEXTS, title: 'Chez Jean-Michel' } },
    )
    const pieces = [...container.querySelectorAll('span[class*="nb"]')].map((n) => n.textContent)
    expect(pieces).toContain('Jean-Michel')
    expect(pieces).toContain('Saint-Aubin')
  })

  it('sets the typed lines askew by the same amount every time', () => {
    const first = draw()
    const tilts = [...first.container.querySelectorAll<HTMLElement>('p')].map((p) =>
      p.getAttribute('style'),
    )
    first.unmount()
    const second = draw()
    expect(
      [...second.container.querySelectorAll<HTMLElement>('p')].map((p) => p.getAttribute('style')),
    ).toEqual(tilts)
    expect(tilts.some((style) => /--rot: -?0\.\d+deg/.test(style ?? ''))).toBe(true)
  })

  it.each(['fr', 'en', 'de', 'es', 'it', 'nl', 'pt'] as const)(
    'speaks the language of the card (%s) and keeps its texts watched',
    (locale) => {
      const { container } = draw(INVITATION, { locale })
      expect(auditFit(cardOf(container))).toEqual([])
    },
  )

  it('allows a break after each slash of the link and nowhere else', () => {
    const { container } = draw()
    const line = [...container.querySelectorAll('p')].find((p) =>
      (p.textContent ?? '').includes('app.example.test'),
    ) as HTMLElement
    expect(line.querySelectorAll('wbr')).toHaveLength(2)
    expect(line.innerHTML).toContain('app.example.test/<wbr>i/<wbr>ABC')
  })

  it('marks the photograph as pending, then as a fallback where no canvas can make it', async () => {
    const { container } = draw(INVITATION, { photoUrl: PHOTO })
    const box = container.querySelector('[data-duotone]') as HTMLElement
    expect(['pending', 'fallback']).toContain(box.getAttribute('data-duotone'))
    await waitFor(() => expect(box.getAttribute('data-duotone')).toBe('fallback'))
    expect(box.querySelector('img')?.className).toContain('plain')
  })
})

describe('Ronéo, the cards that leave something out', () => {
  const SAVE_THE_DATE = { ...INVITATION, short: true, year: '2027' }

  it('prints the date alone, without the hour, when the host gave none', () => {
    const { container } = draw({ ...INVITATION, hours: '' })
    expect(textOf(container)).toContain('Samedi 13 mars')
    expect(textOf(container)).not.toContain('Samedi 13 mars,')
  })

  it('prints the venue alone when the card has no address', () => {
    const { container } = draw({ ...INVITATION, address: null })
    expect(textOf(container)).toContain('chez Léa')
    expect(textOf(container)).not.toContain('Lilas')
  })

  it('prints the address on one line when the host wrote it on several', () => {
    const { container } = draw({ ...INVITATION, address: '4 rue des Lilas\n69003 Lyon' })
    expect(textOf(container)).toContain('chez Léa, 4 rue des Lilas, 69003 Lyon')
  })

  it('prints no place line when the card has neither venue nor address', () => {
    const { container } = draw({ ...INVITATION, venue: '', address: null })
    expect(textOf(container)).not.toContain('chez Léa')
    expect(textOf(container)).toContain('Samedi 13 mars, 20 h')
  })

  it('prints no word from the host when the card has none', () => {
    const { container } = draw({ ...INVITATION, message: null })
    expect(textOf(container)).not.toContain('Apportez un plat')
    expect(textOf(container)).toContain('Répondre')
  })

  it('goes on with the rest of the word on the same line', () => {
    const { container } = draw({ ...INVITATION, more: 'Garez-vous derrière.' })
    expect(textOf(container)).toContain(
      'Apportez un plat, on fournit les verres. Garez-vous derrière.',
    )
  })

  it('writes the year after the date of a save-the-date, and « La suite sur la page » under it', () => {
    const { container } = draw(SAVE_THE_DATE)
    expect(textOf(container)).toContain('Samedi 13 mars 2027')
    expect(textOf(container)).toContain('La suite sur la page.')
  })

  it('writes the bare date of a save-the-date that has no year', () => {
    const { container } = draw({ ...SAVE_THE_DATE, year: null })
    expect(textOf(container)).toMatch(/Samedi 13 mars(?! 2027)/)
  })

  it('puts the date of a story without a photograph in its own band, with the year on a save-the-date', () => {
    const plain = draw(INVITATION, { surface: 'story' })
    expect(textOf(plain.container)).toContain('Samedi 13 mars')
    plain.unmount()
    const save = draw(SAVE_THE_DATE, { surface: 'story' })
    expect(textOf(save.container)).toContain('Samedi 13 mars 2027')
  })

  it('leaves the date out of the story band when a save-the-date has no year', () => {
    const { container } = draw({ ...SAVE_THE_DATE, year: null }, { surface: 'story' })
    expect(textOf(container)).not.toContain('2027')
  })

  it('narrows the title of a square that carries a photograph, so the stamp can sit beside it', () => {
    const plain = draw(INVITATION, { surface: 'square' })
    const plainTitle = plain.container.querySelector('[class*="titleSquare"]')?.className ?? ''
    plain.unmount()
    const withPhoto = draw(INVITATION, { surface: 'square', photoUrl: PHOTO })
    const photoTitle = withPhoto.container.querySelector('[class*="titleSquare"]')?.className ?? ''
    expect(plainTitle).not.toContain('Narrow')
    expect(photoTitle).toContain('Narrow')
  })

  it('sets the household above a card with a programme, on paper', () => {
    const { container } = draw(
      { ...INVITATION, moments: MOMENTS },
      { forHousehold: 'Famille Okafor' },
    )
    expect(container.querySelector('[data-household-name]')).not.toBeNull()
    expect(textOf(container)).toContain('Au programme')
  })

  it('lists a moment without an hour as its label alone', () => {
    const { container } = draw({ ...INVITATION, moments: [{ when: '', label: 'Le gâteau' }] })
    expect(textOf(container)).toContain('Le gâteau')
    expect(container.querySelectorAll('b')).toHaveLength(0)
  })

  it('keeps the programme under the story’s photograph and its word after the programme', () => {
    const { container } = draw(
      { ...INVITATION, moments: MOMENTS },
      { surface: 'story', photoUrl: PHOTO },
    )
    const text = textOf(container)
    expect(text.indexOf('Premiers verres')).toBeLessThan(text.indexOf('Apportez un plat'))
  })
})
