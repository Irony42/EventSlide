import { describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import { PrintCard, type PrintCardTexts } from './PrintCard'
import { renderWithProviders } from '../../../testing/renderWithProviders'
import { auditFit } from '../../../testing/fitAudit'
import { digitOf } from '../../../lib/print/placeDigits'
import { quineGrid } from '../../../lib/print/quineGrid'
import { cardNameOf } from '../../../lib/rsvp/households'
import type { Locale } from '../../../lib/i18n/locale'
import {
  PRINT_DESIGNS,
  UNDRAWN_DESIGNS,
  type GrilleDisc,
  type PrintDesign,
} from '../../../lib/print/printDesigns'

/** The two designs of spec 46 drawn so far. */
const DRAWN: readonly PrintDesign[] = ['quine', 'grille']

const REALISTIC: readonly PrintCardTexts[] = [
  {
    title: 'Fête de l’asso Les Joyeux Pédaleurs',
    tagline: 'La case libre, c’est vous : envoyez vos photos',
    note: null,
    date: 'Samedi 14 juin, salle des fêtes de Vaux',
    table: 'Table 4',
  },
  {
    title: 'Soirée des 10 ans de l’atelier',
    tagline: 'Envoyez vos photos, elles passent sur l’écran.',
    note: null,
    date: 'Vendredi 20 juin, 19 h, l’atelier, 12 rue des Forges',
    table: 'Table 2',
  },
  {
    title: 'Les 18 ans de Maël',
    tagline: 'Entrée libre, photos obligatoires',
    note: 'Ramène un truc à grignoter.',
    date: '14 juin 2026 · Domaine des Tilleuls',
    table: null,
  },
]
const LIMITS: PrintCardTexts = {
  title: 'T'.repeat(60),
  tagline: 'A'.repeat(70),
  note: 'N'.repeat(140),
  date: 'D'.repeat(50),
  table: 'B'.repeat(18),
}
const EMPTY: PrintCardTexts = {
  title: 'Camille & Sacha',
  tagline: null,
  note: null,
  date: null,
  table: null,
}

const draw = (
  design: PrintDesign,
  options: {
    readonly texts?: PrintCardTexts
    readonly joinCode?: string
    readonly forHousehold?: string
    readonly disc?: GrilleDisc
    readonly locale?: Locale
    readonly photoUrl?: string | null
    readonly address?: string | null
  } = {},
) =>
  renderWithProviders(
    <PrintCard
      design={design}
      qr={<svg role="img" aria-label="QR" />}
      focusX={50}
      focusY={50}
      texts={options.texts ?? (REALISTIC[0] as PrintCardTexts)}
      steps
      photoUrl={options.photoUrl ?? null}
      joinCode={options.joinCode ?? 'K7M2QX'}
      address={options.address === undefined ? 'app.example.test' : options.address}
      {...(options.forHousehold === undefined ? {} : { forHousehold: options.forHousehold })}
      {...(options.disc === undefined ? {} : { disc: options.disc })}
    />,
    options.locale === undefined ? {} : { locale: options.locale },
  )

const cardOf = (container: HTMLElement): HTMLElement =>
  container.querySelector('[data-print-card]') as HTMLElement

describe.each(DRAWN)('the %s card', (design) => {
  it.each([...REALISTIC, LIMITS, EMPTY].map((texts, index) => [index, texts] as const))(
    'puts every text in a box that fits it and watches it (vector %i)',
    (_index, texts) => {
      const { container } = draw(design, { texts })
      expect(auditFit(cardOf(container))).toEqual([])
      expect(screen.getByRole('img', { name: 'QR' })).toBeInTheDocument()
    },
  )

  it('keeps the audit clean for a household card of 36 characters, and for no photograph', () => {
    const name = cardNameOf('Famille Okafor-Lefèvre et leurs cousins de Saint-Aubin-sur-Mer !!!')
    const { container } = draw(design, { forHousehold: name, photoUrl: null })
    const card = cardOf(container)
    expect(auditFit(card)).toEqual([])
    const household = card.querySelectorAll('[data-household-name]')
    expect(household).toHaveLength(1)
    expect(household[0]?.hasAttribute('data-text')).toBe(true)
    expect(household[0]?.textContent).toContain('Okafor')
  })

  it('prints no household line for a card that is not a household’s', () => {
    const { container } = draw(design)
    expect(container.querySelector('[data-household-name]')).toBeNull()
  })

  it('prints the code to type, on the card', () => {
    const { container } = draw(design)
    expect(cardOf(container).textContent).toContain('K7M2QX')
    expect(cardOf(container).textContent).toContain('app.example.test')
  })

  it('still prints the code when the address is unknown', () => {
    const { container } = draw(design, { address: null })
    expect(cardOf(container).textContent).toContain('K7M2QX')
  })

  it.each(['fr', 'en', 'de'] as const)('speaks the language of the card (%s)', async (locale) => {
    const { container } = draw(design, { locale })
    expect(auditFit(cardOf(container))).toEqual([])
  })

  it('never lets a compound name break at its hyphen: it is one unbreakable piece', () => {
    const { container } = draw(design, {
      texts: {
        ...(REALISTIC[0] as PrintCardTexts),
        title: 'Famille Okafor-Lefèvre',
        date: '12 rue de la Mairie, Saint-Aubin',
      },
    })
    const pieces = [...container.querySelectorAll('span[class*="nb"]')].map((n) => n.textContent)
    expect(pieces).toEqual(expect.arrayContaining(['Okafor-Lefèvre']))
    expect(cardOf(container).textContent).not.toMatch(/[\u2060\u2011\u00ad]/)
  })

  it('applies French spacing in French only', () => {
    const texts = { ...EMPTY, tagline: 'Prêts ? Scannez !', date: 'Samedi, 20 h' }
    const fr = draw(design, { texts, locale: 'fr' })
    expect(cardOf(fr.container).textContent).toContain('Prêts\u00a0?')
    fr.unmount()
    const en = draw(design, { texts, locale: 'en' })
    expect(cardOf(en.container).textContent).toContain('Prêts ?')
    expect(cardOf(en.container).textContent).not.toContain('\u00a0?')
  })
})

describe('Quine', () => {
  it('prints the numbers of the card its join code draws, and no other', () => {
    const { container } = draw('quine', { joinCode: 'K7M2QX' })
    const numbers = [...container.querySelectorAll('i')].map((n) => Number(n.textContent))
    const expected = quineGrid('K7M2QX')
      .flat()
      .filter((cell): cell is number => cell !== null && cell > 0)
    expect(numbers.sort((a, b) => a - b)).toEqual(expected.sort((a, b) => a - b))
  })

  it('is the same card for the same code whatever the title, and another card for another code', () => {
    const numbersOf = (code: string, title: string) => {
      const { container, unmount } = draw('quine', {
        joinCode: code,
        texts: { ...EMPTY, title },
      })
      const out = [...container.querySelectorAll('i')].map((n) => n.textContent).join(',')
      unmount()
      return out
    }
    expect(numbersOf('K7M2QX', 'Un titre')).toBe(numbersOf('K7M2QX', 'Un tout autre titre'))
    expect(numbersOf('K7M2QX', 'Un titre')).not.toBe(numbersOf('H7K2QM', 'Un titre'))
  })

  it('puts the table in the free cell, and says it is free', () => {
    const { container } = draw('quine')
    const free = container.querySelector('[class*="qFree"]') as HTMLElement
    expect(free.textContent).toContain('Libre')
    expect(free.textContent).toContain('Table 4')
  })

  it('draws no photograph and needs no word from the host', () => {
    const photo =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='
    const { container } = draw('quine', { photoUrl: photo })
    expect(container.querySelector('img')).toBeNull()
  })
})

describe('Grille', () => {
  it('sets the figure of the title: its number, else its first letter', () => {
    const figure = (title: string) => {
      const { container, unmount } = draw('grille', { texts: { ...EMPTY, title } })
      const text = container.querySelector('text')?.textContent
      unmount()
      return text
    }
    expect(figure('Soirée des 10 ans de l’atelier')).toBe(digitOf('Soirée des 10 ans de l’atelier'))
    expect(figure('Soirée des 10 ans de l’atelier')).toBe('10')
    expect(figure('Camille et Sacha')).toBe('C')
  })

  it('draws the figure as an ornament that overlaps on purpose, never as text', () => {
    const { container } = draw('grille')
    const figure = container.querySelector('text') as SVGTextElement
    expect(figure.hasAttribute('data-ornament')).toBe(true)
    expect(figure.hasAttribute('data-overlay')).toBe(true)
    expect(figure.hasAttribute('data-text')).toBe(false)
  })

  it('draws the disc flat, or as its outline', () => {
    const flat = draw('grille', { disc: 'fill' })
    expect(flat.container.querySelector('circle')?.getAttribute('data-disc')).toBe('fill')
    flat.unmount()
    const line = draw('grille', { disc: 'outline' })
    expect(line.container.querySelector('circle')?.getAttribute('data-disc')).toBe('outline')
    expect(line.container.querySelector('circle')?.getAttribute('class')).toMatch(/gDiscLine/)
  })

  it('is flat by default', () => {
    const { container } = draw('grille')
    expect(container.querySelector('circle')?.getAttribute('data-disc')).toBe('fill')
  })
})

describe('the designs of spec 46 that are not drawn yet', () => {
  it.each(UNDRAWN_DESIGNS)('%s wears the Essentiel card, QR and fallback included', (design) => {
    const { container } = draw(design)
    expect(cardOf(container).getAttribute('data-print-card')).toBe('essentiel')
    expect(screen.getByRole('img', { name: 'QR' })).toBeInTheDocument()
  })

  it('knows twenty designs', () => {
    expect(PRINT_DESIGNS).toHaveLength(20)
  })
})
