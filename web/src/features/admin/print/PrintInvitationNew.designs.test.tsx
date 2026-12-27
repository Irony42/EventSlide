import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { PrintCard, type PrintCardInvitation, type PrintCardTexts } from './PrintCard'
import { renderWithProviders } from '../../../testing/renderWithProviders'
import { auditFit } from '../../../testing/fitAudit'
import type { Locale } from '../../../lib/i18n/locale'
import {
  INVITATION_ONLY_DESIGNS,
  UNDRAWN_INVITATION_DESIGNS,
  invitationQrShareOf,
  invitationPhotoOf,
  type InvitationOnlyDesign,
} from '../../../lib/print/printDesigns'
import type { PrintSurface } from './PrintCard'
import { INVITATION_LAYOUTS } from './PrintInvitationNewDesigns'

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
  stamp: 'venez',
  eco: false,
  collar: 'line',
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
  circled: 'plat',
  reply: '27 février',
  replyOn: true,
  short: false,
}

const draw = (
  invitation: PrintCardInvitation = INVITATION,
  options: {
    readonly surface?: PrintSurface
    readonly texts?: PrintCardTexts
    readonly forHousehold?: string
    readonly locale?: Locale
    readonly photoUrl?: string | null
    readonly design?: InvitationOnlyDesign
  } = {},
) =>
  renderWithProviders(
    <PrintCard
      design={options.design ?? 'seyes'}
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

/** The card's text with its no-break spaces read as spaces. */
const textOf = (container: HTMLElement): string =>
  (cardOf(container).textContent ?? '').replaceAll('\u00a0', ' ')

describe('the invitation-only designs', () => {
  it('are five, and all five are drawn since P10', () => {
    expect(INVITATION_ONLY_DESIGNS).toEqual(['seyes', 'roneo', 'carnet', 'bocal', 'cuvee'])
    expect(Object.keys(INVITATION_LAYOUTS)).toEqual(['seyes', 'roneo', 'carnet', 'bocal', 'cuvee'])
    expect(UNDRAWN_INVITATION_DESIGNS).toEqual([])
  })

  it.each(INVITATION_ONLY_DESIGNS)('%s keeps a QR of 39 mm or more on an A6 card', (design) => {
    expect(invitationQrShareOf(design) * 105).toBeGreaterThanOrEqual(40.9)
  })

  it('gives each a photo role: only Ronéo’s is central', () => {
    expect(INVITATION_ONLY_DESIGNS.map(invitationPhotoOf)).toEqual([
      'optional',
      'central',
      'optional',
      'optional',
      'optional',
    ])
  })

  it('refuses to draw one without its invitation: a table card is never one of them', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    expect(() =>
      renderWithProviders(
        <PrintCard
          {...({ design: 'seyes' } as unknown as { design: 'essentiel' })}
          qr={<svg />}
          focusX={50}
          focusY={50}
          texts={TEXTS}
          steps={false}
          photoUrl={null}
          joinCode="K7M2QX"
          address={null}
        />,
      ),
    ).toThrow(/exists only as an invitation/)
    quiet.mockRestore()
  })

  it.each(INVITATION_ONLY_DESIGNS)('draws %s as itself, never as Essentiel', (design) => {
    const { container } = draw(INVITATION, { design })
    expect(cardOf(container).getAttribute('data-print-card')).toBe(design)
  })
})

describe('Cahier Seyès', () => {
  const venueRow = (container: HTMLElement, venue: string): HTMLElement =>
    [...cardOf(container).querySelectorAll<HTMLElement>('[data-text]')].find((row) =>
      (row.textContent ?? '').startsWith(venue.slice(0, 12)),
    ) as HTMLElement

  it.each(['paper', 'square', 'story'] as const)(
    'gives a long venue two ruled lines of the %s composition, so it is not cut at the edge',
    (surface) => {
      const venue =
        'Domaine de la Grande Chartreuse Saint-Hugues, salle des Orangers, Vaulx-en-Velin'
      const { container } = draw({ ...INVITATION, venue }, { surface })
      expect(venueRow(container, venue).style.getPropertyValue('--n')).toBe('2')
    },
  )

  it('keeps a short venue on one line', () => {
    const { container } = draw({ ...INVITATION, venue: 'La Guinguette du Port' })
    expect(venueRow(container, 'La Guinguette').style.getPropertyValue('--n')).toBe('1')
  })

  it.each(['paper', 'square', 'story'] as const)(
    'puts every text of the %s composition in a box that fits it and watches it',
    (surface) => {
      const { container } = draw(INVITATION, { surface })
      expect(auditFit(cardOf(container))).toEqual([])
      expect(cardOf(container).getAttribute('data-surface')).toBe(surface)
    },
  )

  it('prints « Sujet : », the title, the date on the highlighter, the place, the address and the word', () => {
    const { container } = draw()
    const text = textOf(container)
    for (const part of [
      'Sujet',
      'Les 40 ans de Léa',
      'Samedi 13 mars, 20 h',
      'chez Léa',
      '4 rue des Lilas',
      'Apportez',
    ]) {
      expect(text).toContain(part)
    }
  })

  it('sets the date as in the mock-up: the start only and no year, so the highlighter line stays the largest', () => {
    const { container } = draw({ ...INVITATION, hours: '20 h – 2 h' })
    const text = textOf(container)
    expect(text).toContain('Samedi 13 mars, 20 h')
    expect(text).not.toContain('2 h')
    expect(text).not.toContain('2027')
  })

  it('circles the word the host chose, and one word only', () => {
    const { container } = draw()
    const circled = container.querySelectorAll('svg path[d^="M10 31"]')
    expect(circled).toHaveLength(1)
    expect(circled[0]?.closest('span')?.textContent).toBe('plat')
  })

  it('circles nothing when there is no word to circle', () => {
    const { container } = draw({ ...INVITATION, circled: null })
    expect(container.querySelector('svg path[d^="M10 31"]')).toBeNull()
  })

  it('stamps « Réponse avant » and the date when replies are on and have a deadline', () => {
    const { container } = draw()
    const stamp = container.querySelector('[data-ornament]:has([data-text])') as HTMLElement
    expect(stamp.textContent).toMatch(/Réponse avant/)
    expect(stamp.textContent).toContain('27 février')
  })

  it('stamps « À noter » and the day when replies are off, never a deadline nobody can honour', () => {
    const { container } = draw({ ...INVITATION, reply: null, replyOn: false })
    const text = cardOf(container).textContent ?? ''
    expect(text).toContain('À noter')
    expect(text).toContain('13 mars')
    expect(text).not.toContain('Réponse avant')
    expect(text).not.toContain('27 février')
  })

  it.each([
    ['fr', '11 déc.'],
    ['en', 'Dec 11'],
    ['de', '11. Dez.'],
    ['pt', '11 de dez.'],
    ['nl', '11 dec.'],
  ] as const)('stamps the day without its year (%s)', (locale, dayMonth) => {
    const { container } = draw({ ...INVITATION, reply: null, replyOn: false, dayMonth }, { locale })
    const stamp = container.querySelector('[data-ornament]:has([data-text])') as HTMLElement
    expect(stamp.textContent).toContain(dayMonth)
    expect(stamp.textContent).not.toMatch(/\d{4}|\bde$/)
  })

  it('keeps the guillemets of French glued to the word by no-break spaces', () => {
    const { container } = draw()
    const text = cardOf(container).textContent ?? ''
    expect(text).toContain('«\u00a0Apportez')
    expect(text).toContain('verres.\u00a0»')
    expect(text).not.toMatch(/« | »/)
  })

  it('says the rest is on the page when the printed word is cut', () => {
    const { container } = draw({ ...INVITATION, more: 'La suite sur la page.' })
    expect(textOf(container)).toContain('La suite sur la page.')
    expect(auditFit(cardOf(container))).toEqual([])
  })

  it('circles the whole word, not the first place its letters occur', () => {
    const { container } = draw({
      ...INVITATION,
      message: 'Désormais, des fleurs.',
      circled: 'des',
    })
    expect(container.querySelector('svg path[d^="M10 31"]')?.closest('span')?.textContent).toBe(
      'des',
    )
  })

  it('takes the QR on paper, and writes the link instead on an image', () => {
    const paper = draw()
    expect(screen.getByRole('img', { name: 'QR' })).toBeInTheDocument()
    expect(textOf(paper.container)).toContain('Répondre')
    paper.unmount()
    const square = draw(INVITATION, { surface: 'square' })
    expect(square.container.querySelector('svg[aria-label="QR"]')).toBeNull()
    expect(cardOf(square.container).textContent).toContain('Répondre')
    expect(cardOf(square.container).textContent).toContain('app.example.test/i/ABC')
  })

  it('says « Détails » rather than « Répondre » when replies are off', () => {
    const { container } = draw({ ...INVITATION, replyOn: false, reply: null }, { surface: 'story' })
    const text = cardOf(container).textContent ?? ''
    expect(text).toContain('Détails')
    expect(text).not.toContain('Répondre')
  })

  it('adds the spiral and the holes of a notebook to the story only', () => {
    const story = draw(INVITATION, { surface: 'story' })
    expect(story.container.querySelectorAll('svg circle').length).toBeGreaterThan(10)
    story.unmount()
    const square = draw(INVITATION, { surface: 'square' })
    expect(square.container.querySelectorAll('svg circle')).toHaveLength(0)
  })

  it('lists the programme in the paper’s left column, and hides the photograph then', () => {
    const moments = [
      { when: '20 h', label: 'Premiers verres' },
      { when: '21 h', label: 'Le dîner' },
    ]
    const { container } = draw({ ...INVITATION, moments }, { photoUrl: 'data:image/png;base64,AA' })
    const text = cardOf(container).textContent ?? ''
    expect(text).toContain('Au programme')
    expect(text).toContain('Premiers verres')
    expect(container.querySelector('img')).toBeNull()
  })

  it('shows the photograph, taped, when there is no programme', () => {
    const { container } = draw(INVITATION, { photoUrl: 'data:image/png;base64,AA' })
    expect(container.querySelector('img')).not.toBeNull()
  })

  it('prints the « tenue » line only when the card carries one', () => {
    const without = draw()
    expect(cardOf(without.container).textContent).not.toContain('Tenue')
    without.unmount()
    const withDress = draw({ ...INVITATION, dress: 'chemise à fleurs' })
    expect(cardOf(withDress.container).textContent).toMatch(/Tenue\s*:\s*chemise à fleurs/)
  })

  it('leaves out the place and the address when the card has none (the image hides the address)', () => {
    const { container } = draw({ ...INVITATION, venue: null, address: null })
    const text = cardOf(container).textContent ?? ''
    expect(text).not.toContain('chez Léa')
    expect(auditFit(cardOf(container))).toEqual([])
  })

  it('places the household’s name on the ruling under the title, as a text that is watched', () => {
    const { container } = draw(INVITATION, { forHousehold: 'Famille Okafor-Lefèvre' })
    const households = container.querySelectorAll('[data-household-name]')
    expect(households).toHaveLength(1)
    expect(households[0]?.hasAttribute('data-text')).toBe(true)
    expect(households[0]?.textContent?.replaceAll('\u00a0', ' ')).toContain(
      'Pour : Famille Okafor-Lefèvre',
    )
    expect(auditFit(cardOf(container))).toEqual([])
  })

  it('prints no household line for a card that is not a household’s', () => {
    expect(draw().container.querySelector('[data-household-name]')).toBeNull()
  })

  it.each(['fr', 'en', 'de', 'es', 'it', 'nl', 'pt'] as const)(
    'speaks the language of the card (%s) and keeps its texts watched',
    (locale) => {
      const { container } = draw(INVITATION, { locale })
      expect(auditFit(cardOf(container))).toEqual([])
      expect((cardOf(container).textContent ?? '').includes('Sujet')).toBe(locale === 'fr')
    },
  )

  it('keeps a compound name in one piece', () => {
    const { container } = draw(
      { ...INVITATION, address: '12 rue de la Mairie, Saint-Aubin' },
      { texts: { ...TEXTS, title: 'Chez Jean-Michel' } },
    )
    const pieces = [...container.querySelectorAll('span[class*="nb"]')].map((n) => n.textContent)
    expect(pieces).toContain('Jean-Michel')
  })

  it('prints the readable link of a Cuvée story once, and keeps each identifier whole', () => {
    const link = 'Infos : evtsl.fr/i/00000000/00000008'
    const story = draw({ ...INVITATION, link }, { design: 'cuvee', surface: 'story' })
    expect(textOf(story.container).match(/00000008/g)).toHaveLength(1)
    const paper = draw({ ...INVITATION, link }, { design: 'cuvee', surface: 'paper' })
    const pieces = [...paper.container.querySelectorAll('span[class*="nowrap"]')].map(
      (n) => n.textContent,
    )
    expect(pieces).toEqual(['evtsl.fr/', 'i/', '00000000/', '00000008'])
  })
})
