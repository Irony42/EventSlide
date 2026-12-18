import { describe, expect, it } from 'vitest'
import { PrintCard, type PrintCardInvitation, type PrintCardTexts } from './PrintCard'
import type { PrintSurface } from './PrintCard'
import { renderWithProviders } from '../../../testing/renderWithProviders'
import { auditFit } from '../../../testing/fitAudit'
import type { Locale } from '../../../lib/i18n/locale'

const TEXTS: PrintCardTexts = {
  title: 'Crémaillère chez Inès et Malo',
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
  design: 'bocal' | 'cuvee',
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
      design={design}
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

const PACKAGING = ['bocal', 'cuvee'] as const

describe.each(PACKAGING)('%s', (design) => {
  it.each(['paper', 'square', 'story'] as const)(
    'puts every text of the %s composition in a box that fits it and watches it',
    (surface) => {
      for (const photoUrl of [null, PHOTO]) {
        const { container, unmount } = draw(design, INVITATION, { surface, photoUrl })
        expect(cardOf(container).getAttribute('data-print-card')).toBe(design)
        expect(auditFit(cardOf(container))).toEqual([])
        unmount()
      }
    },
  )

  it.each(['paper', 'square', 'story'] as const)(
    'puts the household’s name in its own box on the %s composition',
    (surface) => {
      const { container } = draw(design, INVITATION, {
        surface,
        forHousehold: 'Famille Okafor-Lefèvre',
      })
      const line = container.querySelector('[data-household-name]')
      expect(line?.textContent?.replaceAll('\u00a0', ' ')).toContain(
        'Pour : Famille Okafor-Lefèvre',
      )
      expect(auditFit(cardOf(container))).toEqual([])
    },
  )

  it('says the paper’s link with the QR, and the images’ with the readable link', () => {
    const paper = draw(design)
    expect(paper.container.querySelector('svg[aria-label="QR"]')).not.toBeNull()
    paper.unmount()
    const square = draw(design, INVITATION, { surface: 'square' })
    expect(square.container.querySelector('svg[aria-label="QR"]')).toBeNull()
    expect(textOf(square.container)).toContain('evtsl.fr/atelier10')
  })

  it('prints « Détails : » rather than « Répondre : » when replies are off', () => {
    const { container } = draw(design, { ...INVITATION, replyOn: false }, { surface: 'story' })
    expect(textOf(container)).toContain(
      design === 'cuvee' ? 'Détails : evtsl.fr/atelier10' : 'evtsl.fr/atelier10',
    )
    expect(textOf(container)).not.toContain('Répondre')
  })

  it('prints the programme from the moments, and leaves it out of the short version', () => {
    const full = draw(design)
    for (const moment of MOMENTS) expect(textOf(full.container)).toContain(moment.label)
    full.unmount()
    const short = draw(design, { ...INVITATION, short: true })
    expect(textOf(short.container)).not.toContain('Buffet')
    expect(textOf(short.container)).not.toContain('Venez voir')
  })

  it('draws the photograph only when the host chose one', () => {
    expect(draw(design).container.querySelector('[class*="photo"]')).toBeNull()
    expect(
      draw(design, INVITATION, { photoUrl: PHOTO }).container.querySelector('[class*="photo"] img'),
    ).not.toBeNull()
  })
})

describe('Bocal', () => {
  it('splits the title into the occasion and the rest, and parodies the preserve’s mentions', () => {
    const { container } = draw('bocal', { ...INVITATION, moments: [] })
    const text = textOf(container)
    expect(text).toContain('Crémaillère')
    expect(text).toContain('chez Inès et Malo')
    expect(text).toContain('Contient : des amis et de la bonne humeur')
    expect(text).toContain('Mis en fête le')
    expect(text).toContain('Samedi 2 octobre, 18 h 30')
    expect(text).toContain('À consommer sans modération chez')
    expect(text).toContain('Conseil du pot :')
  })

  it('wraps a title with no occasion in « Fête maison »', () => {
    const { container } = renderWithProviders(
      <PrintCard
        design="bocal"
        invitation={INVITATION}
        qr={<svg role="img" aria-label="QR" />}
        focusX={50}
        focusY={50}
        texts={{ ...TEXTS, title: 'Les 18 ans de Maël' }}
        steps={false}
        photoUrl={null}
        joinCode=""
        address={null}
      />,
    )
    expect(textOf(container)).toContain('Fête maison')
    expect(textOf(container)).toContain('Les 18 ans de Maël')
  })

  it('does not say « chez » twice before the venue', () => {
    const { container } = draw('bocal', { ...INVITATION, venue: 'chez Léa' })
    expect(textOf(container)).toContain('À consommer sans modération chez')
    expect(textOf(container)).not.toContain('chez chez')
    expect(textOf(container)).toContain('Léa, 27 rue du Four')
  })

  it('replaces « Contient : des amis » by the household on its card', () => {
    const { container } = draw('bocal', INVITATION, { forHousehold: 'Les Durand' })
    expect(textOf(container)).not.toContain('Contient')
  })

  it('keeps the gingham in the host’s colour in full colour, and a 25 % screen in eco mode', () => {
    const full = draw('bocal')
    expect(full.container.querySelectorAll('pattern rect').length).toBe(3)
    full.unmount()
    const eco = draw('bocal', { ...INVITATION, eco: true })
    expect(eco.container.querySelectorAll('pattern rect').length).toBe(1)
    expect(eco.container.querySelector('[data-eco]')).not.toBeNull()
  })

  it('says it again in the short version: the address follows', () => {
    const { container } = draw('bocal', { ...INVITATION, short: true })
    expect(textOf(container)).toContain('l’adresse suit')
    expect(textOf(container)).toContain('À consommer sans modération bientôt')
  })
})

describe('Cuvée', () => {
  it('prints the host’s title alone, the vintage of the date, the appellation and the jokes', () => {
    const { container } = draw('cuvee', { ...INVITATION, moments: [] })
    const text = textOf(container)
    expect(text).toContain('Crémaillère chez Inès et Malo')
    expect(text).not.toContain('Cuvée Crémaillère')
    expect(text).toContain('Millésime 2027')
    expect(text).toContain('Appellation Soirée Contrôlée')
    expect(text).toContain('Mis en fête à la propriété')
    expect(text).toContain('Teneur en bons moments : 100 %')
    expect(text).toContain('Samedi 2 octobre 2027, 18 h 30')
  })

  it('hides the vintage when the date has no year', () => {
    const { container } = draw('cuvee', { ...INVITATION, year: null })
    expect(textOf(container)).not.toContain('Millésime')
  })

  it('swaps the appellation for the photograph in the oval', () => {
    const { container } = draw('cuvee', INVITATION, { photoUrl: PHOTO })
    expect(textOf(container)).not.toContain('Appellation')
    expect(container.querySelector('[class*="photo"] img')).not.toBeNull()
  })

  it('lists the moments as tasting notes on the back label', () => {
    const { container } = draw('cuvee')
    expect(textOf(container)).toContain('Notes de dégustation :')
    expect(textOf(container)).not.toContain('Teneur en bons moments')
  })

  it('draws the collar as a rule, or as a flat band on the host’s choice', () => {
    const line = draw('cuvee')
    expect(line.container.querySelector('[class*="collarFull"]')).toBeNull()
    line.unmount()
    const full = draw('cuvee', { ...INVITATION, collar: 'full' })
    expect(full.container.querySelector('[class*="collarFull"]')).not.toBeNull()
  })

  it('marks the oval so the e2e can hold every text off its rule', () => {
    const { container } = draw('cuvee')
    const oval = container.querySelector('[data-oval]')
    expect(oval?.getAttribute('data-ornament')).toBe('')
    expect(oval?.getAttribute('data-oval-inset')).toBe('2')
  })
})

describe('Cuvée, the cards that leave something out', () => {
  it('lists a moment without an hour as its label alone', () => {
    const { container } = draw('cuvee', {
      ...INVITATION,
      moments: [{ when: '', label: 'Le gâteau' }],
    })
    expect(textOf(container)).toContain('Le gâteau')
  })

  it('keeps the host’s word off the back label of a household’s card', () => {
    const { container } = draw(
      'cuvee',
      { ...INVITATION, moments: [] },
      { forHousehold: 'Famille Okafor' },
    )
    expect(textOf(container)).toContain('Famille Okafor')
    expect(textOf(container)).not.toContain('Venez voir ce qu’on a fabriqué')
  })

  it('prints the host’s word on the back label when there is no programme and no household', () => {
    const { container } = draw('cuvee', { ...INVITATION, moments: [] })
    expect(textOf(container)).toContain('Venez voir ce qu’on a fabriqué')
  })

  it('prints no word on the back label when the host wrote none', () => {
    const { container } = draw('cuvee', { ...INVITATION, moments: [], message: null })
    expect(textOf(container)).not.toContain('Venez voir')
  })

  it('prints the address alone on the label when the card has no venue', () => {
    const { container } = draw('cuvee', { ...INVITATION, venue: null })
    expect(textOf(container)).toContain('27 rue du Four, Rennes')
  })

  it('prints no place line when the card has neither venue nor address', () => {
    const { container } = draw('cuvee', { ...INVITATION, venue: null, address: null })
    expect(textOf(container)).not.toContain('Rennes')
  })
})
