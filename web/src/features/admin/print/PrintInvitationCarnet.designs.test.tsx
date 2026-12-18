import { describe, expect, it } from 'vitest'
import { PrintCard, type PrintCardInvitation, type PrintCardTexts } from './PrintCard'
import type { PrintSurface } from './PrintCard'
import { renderWithProviders } from '../../../testing/renderWithProviders'
import { auditFit } from '../../../testing/fitAudit'
import type { Locale } from '../../../lib/i18n/locale'

const TEXTS: PrintCardTexts = {
  title: 'Soirée des 10 ans de l’atelier',
  tagline: null,
  note: null,
  date: null,
  table: null,
}

const MOMENTS = [
  { when: '18 h 30', label: 'Accueil, visite' },
  { when: '19 h 30', label: 'Mot de bienvenue' },
  { when: '20 h', label: 'Buffet' },
  { when: '21 h 30', label: 'Musique' },
]

const INVITATION: PrintCardInvitation = {
  eyebrow: 'Invitation',
  day: 'samedi 2 octobre 2027',
  dayShort: '2 oct. 2027',
  dayLong: 'samedi 2 octobre',
  dayMonth: '2 oct.',
  moreLabel: 'La suite sur la page.',
  hours: '18 h 30',
  venue: 'L’atelier',
  address: '27 rue du Four, Rennes',
  message: 'Venez voir ce qu’on a fabriqué en dix ans.',
  more: null,
  link: 'Infos et mur photo : evtsl.fr/atelier10',
  year: '2027',
  moments: MOMENTS,
  dress: null,
  circled: null,
  stamp: 'venez',
  eco: false,
  collar: 'line',
  reply: null,
  replyOn: true,
  short: false,
}

const PHOTO = 'data:image/png;base64,AA'

const draw = (
  invitation: PrintCardInvitation = INVITATION,
  options: {
    readonly surface?: PrintSurface
    readonly forHousehold?: string
    readonly locale?: Locale
    readonly photoUrl?: string | null
  } = {},
) =>
  renderWithProviders(
    <PrintCard
      design="carnet"
      invitation={invitation}
      surface={options.surface ?? 'paper'}
      qr={<svg role="img" aria-label="QR" />}
      focusX={50}
      focusY={50}
      texts={TEXTS}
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
  (cardOf(container).textContent ?? '').replaceAll('\u00a0', ' ')

describe('Carnet de bal', () => {
  it.each(['paper', 'square', 'story'] as const)(
    'puts every text of the %s composition in a box that fits it and watches it',
    (surface) => {
      const { container } = draw(INVITATION, { surface, photoUrl: PHOTO })
      expect(cardOf(container).getAttribute('data-print-card')).toBe('carnet')
      expect(auditFit(cardOf(container))).toEqual([])
    },
  )

  it('prints the programme: its title, one row per moment, and the line left to fill', () => {
    const { container } = draw()
    const text = textOf(container)
    expect(text).toContain('Au programme de la soirée')
    for (const moment of MOMENTS) {
      expect(text).toContain(moment.when)
      expect(text).toContain(moment.label)
    }
    expect(container.querySelectorAll('[data-moment]').length).toBe(4)
    expect(text).toContain('Votre danse :')
  })

  it('falls back to one large date-and-place line, with no programme block, when no moment is given', () => {
    const { container } = draw({ ...INVITATION, moments: [] })
    const text = textOf(container)
    expect(text).not.toContain('Au programme')
    expect(text).not.toContain('Votre danse')
    expect(text).toContain('Samedi 2 octobre')
    expect(text).toContain('L’atelier')
    expect(text).toContain('27 rue du Four, Rennes')
    expect(auditFit(cardOf(container))).toEqual([])
  })

  it('gives the start of the evening alone in the fallback, never a range ending at « 0 h »', () => {
    const { container } = draw({ ...INVITATION, moments: [], hours: '18 h 30 – 0 h' })
    const text = textOf(container)
    expect(text).toContain('18 h 30')
    expect(text).not.toContain('0 h')
  })

  it.each(['paper', 'square', 'story'] as const)(
    'puts the household’s name on the last line of the %s composition, in place of « Votre danse : »',
    (surface) => {
      for (const moments of [MOMENTS, []]) {
        const { container, unmount } = draw(
          { ...INVITATION, moments },
          { surface, forHousehold: 'Famille Okafor-Lefèvre' },
        )
        const line = container.querySelector('[data-household-name]')
        expect(line?.textContent?.replaceAll('\u00a0', ' ')).toBe('Pour : Famille Okafor-Lefèvre')
        expect(textOf(container)).not.toContain('Votre danse')
        expect(auditFit(cardOf(container))).toEqual([])
        unmount()
      }
    },
  )

  it('says the paper’s link with the QR, and the images’ with the readable link', () => {
    const paper = draw()
    expect(paper.container.querySelector('svg[aria-label="QR"]')).not.toBeNull()
    expect(textOf(paper.container)).not.toContain('evtsl.fr/atelier10')
    paper.unmount()
    const square = draw(INVITATION, { surface: 'square' })
    expect(square.container.querySelector('svg[aria-label="QR"]')).toBeNull()
    expect(textOf(square.container)).toContain('Répondre : evtsl.fr/atelier10')
  })

  it('prints « Détails : » rather than « Répondre : » when replies are off', () => {
    const { container } = draw({ ...INVITATION, replyOn: false }, { surface: 'story' })
    expect(textOf(container)).toContain('Détails : evtsl.fr/atelier10')
  })

  it('wraps the host’s word in the guillemets of its language, and prints the dress line', () => {
    const fr = draw({ ...INVITATION, dress: 'chemise à fleurs' })
    expect(textOf(fr.container)).toContain('« Venez voir ce qu’on a fabriqué en dix ans. »')
    expect(textOf(fr.container)).toContain('Tenue : chemise à fleurs')
    fr.unmount()
    const en = draw(INVITATION, { locale: 'en' })
    expect(textOf(en.container)).toContain('“Venez voir')
  })

  it('draws the cord in the host’s colour only: nothing of its text depends on it', () => {
    const { container } = draw()
    expect(container.querySelector('svg path[class*="cordLine"]')).not.toBeNull()
    expect(cardOf(container).innerHTML).not.toMatch(/style="[^"]*color:/)
  })

  it('keeps the short version to the title, the date and a word: no place, no programme', () => {
    const { container } = draw({ ...INVITATION, short: true })
    const text = textOf(container)
    expect(text).toContain('Samedi 2 octobre 2027')
    expect(text).toContain('La suite sur la page.')
    expect(text).not.toContain('L’atelier')
    expect(text).not.toContain('Au programme')
  })

  it('shows the photograph only when the host chose one', () => {
    expect(draw().container.querySelector('[class*="photo"]')).toBeNull()
    expect(
      draw(INVITATION, { photoUrl: PHOTO }).container.querySelector('[class*="photo"] img'),
    ).not.toBeNull()
  })
})

describe('Carnet de bal, the cards that leave something out', () => {
  it('writes the title and the date alone on the cover of a story, short or not', () => {
    const save = draw({ ...INVITATION, short: true, year: '2027' }, { surface: 'story' })
    expect(textOf(save.container)).toContain('Samedi 2 octobre 2027')
    expect(textOf(save.container)).not.toContain('L’atelier')
  })

  it('writes the bare date of a short card that has no year', () => {
    const { container } = draw({ ...INVITATION, short: true, year: null })
    expect(textOf(container)).not.toContain('2027')
    expect(textOf(container)).toContain('Samedi 2 octobre')
  })

  it('writes the date without an hour when the host gave none', () => {
    const { container } = draw({ ...INVITATION, hours: '', moments: MOMENTS })
    expect(textOf(container)).toContain('Samedi 2 octobre')
    expect(textOf(container)).not.toMatch(/octobre,/)
  })

  it('leaves the place out of the programme head when the card has none', () => {
    const { container } = draw(
      { ...INVITATION, venue: '', address: null, moments: MOMENTS },
      { surface: 'story' },
    )
    expect(container.querySelectorAll('[data-moment]')).toHaveLength(MOMENTS.length)
    expect(textOf(container)).not.toContain('L’atelier')
  })

  it('draws a moment without an hour as its label alone', () => {
    const { container } = draw({ ...INVITATION, moments: [{ when: '', label: 'Le gâteau' }] })
    expect(container.querySelector('[data-moment] b')?.textContent).toBe('')
    expect(textOf(container)).toContain('Le gâteau')
  })

  it('prints no venue and no address in the fallback line when the card has neither', () => {
    const { container } = draw({ ...INVITATION, venue: null, address: null, moments: [] })
    expect(container.querySelector('[class*="venue"]')).toBeNull()
    expect(container.querySelector('[class*="where"]')).toBeNull()
  })

  it('leaves the hour out of the fallback line when the host gave none', () => {
    const { container } = draw({ ...INVITATION, hours: '', moments: [] })
    expect(container.querySelector('[class*="hours"]')).toBeNull()
  })

  it('keeps the venue and the address of the fallback line off the cover of a story', () => {
    const { container } = draw({ ...INVITATION, moments: [] }, { surface: 'story' })
    expect(container.querySelector('[class*="venue"]')).toBeNull()
    expect(container.querySelector('[class*="where"]')).toBeNull()
  })

  it('writes the household in place of the line to fill, and the dance line otherwise', () => {
    const plain = draw({ ...INVITATION, moments: MOMENTS })
    expect(textOf(plain.container)).toContain('Votre danse')
    plain.unmount()
    const house = draw({ ...INVITATION, moments: MOMENTS }, { forHousehold: 'Famille Okafor' })
    expect(textOf(house.container)).toContain('Famille Okafor')
    expect(textOf(house.container)).not.toContain('Votre danse')
  })

  it('draws the word without the guillemets when the host wrote only a dress line', () => {
    const { container } = draw({ ...INVITATION, message: null, dress: 'robe longue' })
    expect(textOf(container)).toContain('robe longue')
  })

  it('goes on with the rest of the word after the quote', () => {
    const { container } = draw({ ...INVITATION, more: 'Garez-vous derrière.' })
    expect(textOf(container)).toContain('Garez-vous derrière.')
  })

  it('draws no word at all when the host wrote neither a word nor a dress line', () => {
    const { container } = draw({ ...INVITATION, message: null, dress: null })
    expect(container.querySelector('[class*="word"]')).toBeNull()
  })
})
