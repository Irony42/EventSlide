import { describe, expect, it, vi } from 'vitest'
import { act, screen, waitFor, within } from '@testing-library/react'
import { PrintCard, type PrintCardTexts } from './PrintCard'
import { renderWithProviders } from '../../../testing/renderWithProviders'
import { auditFit } from '../../../testing/fitAudit'
import { digitOf } from '../../../lib/print/placeDigits'
import { quineGrid } from '../../../lib/print/quineGrid'
import { cardNameOf } from '../../../lib/rsvp/households'
import type { Locale } from '../../../lib/i18n/locale'
import {
  PRINT_DESIGNS,
  type ConserveVariant,
  type GrilleDisc,
  type PrintDesign,
} from '../../../lib/print/printDesigns'
import type { CarreauBorder, CarreauMotif } from '../../../lib/print/tiles'

/** The five designs of spec 46. */
const DRAWN: readonly PrintDesign[] = ['quine', 'carreau', 'conserve', 'fanzine', 'grille']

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
    readonly motif?: CarreauMotif
    readonly border?: CarreauBorder
    readonly variant?: ConserveVariant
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
      {...(options.motif === undefined ? {} : { motif: options.motif })}
      {...(options.border === undefined ? {} : { border: options.border })}
      {...(options.variant === undefined ? {} : { variant: options.variant })}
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

describe('Grille, once the face is in', () => {
  const stub = (width: number, ready: Promise<unknown>) => {
    const proto = SVGElement.prototype as unknown as { getBBox?: () => { width: number } }
    const had = Object.getOwnPropertyDescriptor(proto, 'getBBox')
    proto.getBBox = () => ({ width })
    Object.defineProperty(document, 'fonts', { configurable: true, value: { ready } })
    return () => {
      if (had === undefined) delete proto.getBBox
      else Object.defineProperty(proto, 'getBBox', had)
      Reflect.deleteProperty(document, 'fonts')
    }
  }

  it('moves the figure by its measured width, again when the face arrives', async () => {
    const restore = stub(120, Promise.resolve())
    try {
      const { container } = draw('grille', { texts: { ...EMPTY, title: 'Les 10 ans' } })
      await act(async () => {
        await Promise.resolve()
      })
      const x = container.querySelector('text')?.getAttribute('x')
      expect(Number(x)).not.toBe(20)
    } finally {
      restore()
    }
  })

  it('does not move the figure when the face arrives after the card is gone, or measures nothing', async () => {
    let arrive: () => void = () => undefined
    const restore = stub(0, new Promise<void>((resolve) => (arrive = resolve)))
    try {
      const gone = draw('grille')
      gone.unmount()
      const empty = draw('grille')
      await act(async () => {
        arrive()
        await Promise.resolve()
      })
      expect(empty.container.querySelector('text')?.getAttribute('x')).toBe('20.00')
    } finally {
      restore()
    }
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

describe('Carreau', () => {
  const patternOf = (motif: CarreauMotif) => {
    const { container, unmount } = draw('carreau', { motif })
    const shapes = container.querySelector('pattern')?.innerHTML ?? ''
    unmount()
    return shapes
  }

  it('draws three different patterns, each from the tiles it declares', () => {
    const [daisy, lozenge, cross] = [
      patternOf('marguerite'),
      patternOf('losange'),
      patternOf('croix'),
    ]
    expect(new Set([daisy, lozenge, cross]).size).toBe(3)
    expect(daisy).toContain('ellipse')
    expect(lozenge).not.toContain('ellipse')
  })

  it('is the daisy with the full border by default', () => {
    const { container } = draw('carreau')
    expect(container.querySelector('[data-border]')?.getAttribute('data-border')).toBe('full')
    expect(container.querySelector('path[fill-rule="evenodd"]')?.getAttribute('d')).toContain(
      'M200 200H1000V1600H200Z',
    )
  })

  it('opens the thin border one tile in, not two', () => {
    const { container } = draw('carreau', { border: 'thin' })
    expect(container.querySelector('[data-border]')?.getAttribute('data-border')).toBe('thin')
    expect(container.querySelector('path[fill-rule="evenodd"]')?.getAttribute('d')).toContain(
      'M100 100H1100V1700H100Z',
    )
  })

  it('puts the QR on a white square of the medallion, with no tile under it', () => {
    const { container } = draw('carreau')
    const medal = container.querySelector('[class*="cMedal"]') as HTMLElement
    expect(within(medal).getByRole('img', { name: 'QR' })).toBeInTheDocument()
    expect(medal.querySelector('[class*="cSquare"]')).not.toBeNull()
    expect(medal.hasAttribute('data-ornament')).toBe(true)
  })

  it('shows only the day of the date, between two rules, and the table under it', () => {
    const { container } = draw('carreau')
    const card = cardOf(container).textContent ?? ''
    expect(card).toContain('Samedi 14 juin')
    expect(card).not.toContain('salle des fêtes')
    expect(card).toContain('Table 4')
  })

  it('gives the table line to the household', () => {
    const { container } = draw('carreau', { forHousehold: 'Famille Okafor' })
    const card = cardOf(container).textContent ?? ''
    expect(card).toContain('Famille Okafor')
    expect(card).not.toContain('Table 4')
  })
})

describe('Conserve', () => {
  const lineOf = (container: HTMLElement) =>
    container.querySelector('[class*="csYear"]')?.textContent

  it('reads the vintage in the date, and falls back to the year of the print day', () => {
    const dated = draw('conserve', { texts: { ...EMPTY, date: 'Samedi 7 juin 2031, chez Jo' } })
    expect(lineOf(dated.container)).toBe('2031')
    dated.unmount()
    vi.useFakeTimers({ now: new Date('2027-03-02T10:00:00Z'), toFake: ['Date'] })
    try {
      const undated = draw('conserve', { texts: { ...EMPTY, date: 'Samedi 7 juin, chez Jo' } })
      expect(lineOf(undated.container)).toBe('2027')
    } finally {
      vi.useRealTimers()
    }
  })

  it('numbers the third medal after the table, or gives it to the evening', () => {
    const medal = (table: string | null) => {
      const { container, unmount } = draw('conserve', { texts: { ...EMPTY, table } })
      const text = container.querySelectorAll('[class*="csMedals"] > *')[2]?.textContent
      unmount()
      return text
    }
    expect(medal('Table 12')).toContain('table n° 12')
    expect(medal('Les amis')).toContain('de la fête')
    expect(medal(null)).toContain('de la fête')
    // A number too long for the medal is not squeezed in.
    expect(medal('Table 12345')).toContain('de la fête')
  })

  it('turns the word of the host into the list of ingredients, and prints none without a word', () => {
    const word = draw('conserve', { texts: { ...EMPTY, note: 'farine, beurre, amis' } })
    expect(cardOf(word.container).textContent).toContain('farine, beurre, amis')
    expect(word.container.querySelector('[class*="csIngredients"] b')?.textContent).toMatch(
      /^Ingrédients/,
    )
    word.unmount()
    const none = draw('conserve', { texts: { ...EMPTY, note: null } })
    expect(none.container.querySelector('[class*="csIngredients"]')).toBeNull()
  })

  it('puts the QR in the oval, between the vintage and the year', () => {
    const { container } = draw('conserve')
    const oval = container.querySelector('[class*="csOval"]') as HTMLElement
    expect(oval.hasAttribute('data-ornament')).toBe(true)
    expect(within(oval).getByRole('img', { name: 'QR' })).toBeInTheDocument()
    expect(oval.textContent).toContain('Millésime')
  })

  it('is solid by default and draws lines only on request', () => {
    expect(
      draw('conserve').container.querySelector('[data-variant]')?.getAttribute('data-variant'),
    ).toBe('full')
    const lines = draw('conserve', { variant: 'lines' })
    expect(lines.container.querySelector('[data-variant]')?.getAttribute('data-variant')).toBe(
      'lines',
    )
  })

  it('says its fixed words in every language the app speaks, each in a box that is watched', () => {
    for (const locale of ['fr', 'en', 'de', 'es', 'it', 'nl', 'pt'] as const) {
      const { container, unmount } = draw('conserve', {
        locale,
        texts: REALISTIC[0] as PrintCardTexts,
      })
      expect(auditFit(cardOf(container))).toEqual([])
      expect(container.querySelectorAll('[class*="csMedal"] [data-text]')).toHaveLength(6)
      unmount()
    }
  })
})

describe('Fanzine', () => {
  const photo =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='
  const titleOf = (container: HTMLElement) =>
    container.querySelector('[class*="fTitle"]')?.innerHTML

  it('cuts the title into words, the same collage for the same title', () => {
    const one = draw('fanzine', { texts: { ...EMPTY, title: 'Les 18 ans de Maël' } })
    const first = titleOf(one.container)
    one.unmount()
    const again = draw('fanzine', { texts: { ...EMPTY, title: 'Les 18 ans de Maël' } })
    expect(titleOf(again.container)).toBe(first)
    expect(again.container.querySelectorAll('[class*="fWord"]')).toHaveLength(5)
    again.unmount()
    const other = draw('fanzine', { texts: { ...EMPTY, title: 'Les 19 ans de Maël' } })
    expect(titleOf(other.container)).not.toBe(first)
  })

  it('sets a word that holds a digit in solid black', () => {
    const { container } = draw('fanzine', { texts: { ...EMPTY, title: 'Les 18 ans' } })
    const papers = [...container.querySelectorAll('[class*="fPaper"]')]
    expect(papers.map((p) => /fSolid/.test(p.className))).toEqual([false, true, false])
  })

  it('stands the monogram in the frame when there is no photograph, in no halftone', () => {
    const { container } = draw('fanzine', { texts: { ...EMPTY, title: 'Les 18 ans de Maël' } })
    expect(container.querySelector('[class*="fMono"]')?.textContent).toBe('18')
    expect(container.querySelector('[class*="fDots"]')).toBeNull()
    expect(container.querySelector('[data-print-photo]')).toBeNull()
  })

  it('draws a photograph as vector dots, never as an image, and keeps no picture on the card', () => {
    const { container } = draw('fanzine', { photoUrl: photo })
    expect(container.querySelector('[class*="fDots"]')).not.toBeNull()
    expect(container.querySelector('[class*="fMono"]')).toBeNull()
    expect(container.querySelector('img')).toBeNull()
    expect(cardOf(container).innerHTML).not.toContain('data:image')
  })

  it('says the picture is pending, then carries its natural size once the dots are drawn', async () => {
    vi.stubGlobal(
      'Image',
      class {
        naturalWidth = 640
        naturalHeight = 480
        onload: (() => void) | null = null
        set src(_: string) {
          queueMicrotask(() => this.onload?.())
        }
      },
    )
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ({
      drawImage: () => undefined,
      getImageData: (_x: number, _y: number, w: number, h: number) => ({
        data: new Uint8ClampedArray(w * h * 4).map((_, i) => (i % 4 === 3 ? 255 : (i * 7) % 256)),
      }),
    })) as never)
    try {
      const { container } = draw('fanzine', { photoUrl: 'data:image/png;base64,FANZINE-HALFTONE' })
      expect(container.querySelector('[data-halftone-pending]')).not.toBeNull()
      await waitFor(() => expect(container.querySelector('[data-print-photo]')).not.toBeNull())
      expect(
        container.querySelector('[data-natural-width]')?.getAttribute('data-natural-width'),
      ).toBe('640')
      expect(container.querySelector('[class*="fDots"]')?.getAttribute('d')).not.toBe('')
    } finally {
      vi.unstubAllGlobals()
      vi.restoreAllMocks()
    }
  })

  it('types the date, highlighted, then the rest of it, the table, the tagline and the code', () => {
    const { container } = draw('fanzine')
    const mach = container.querySelector('[class*="fMach"]') as HTMLElement
    expect(mach.querySelector('[class*="fHl"]')?.textContent).toBe('Samedi 14 juin')
    expect(mach.textContent).toContain('salle des fêtes de Vaux')
    expect(mach.textContent).toContain('Table 4')
    expect(mach.textContent).toContain('K7M2QX')
  })

  it('gives the table line to the household, and the word to the marker', () => {
    const { container } = draw('fanzine', {
      forHousehold: 'Famille Okafor',
      texts: { ...EMPTY, note: 'Ramène un truc à grignoter.' },
    })
    expect(container.querySelector('[class*="fMach"]')?.textContent).toContain('Famille Okafor')
    expect(container.querySelector('[class*="fNote"]')?.textContent).toBe(
      'Ramène un truc à grignoter.',
    )
  })
})

describe('the twenty designs', () => {
  it('knows twenty designs, all drawn', () => {
    expect(PRINT_DESIGNS).toHaveLength(20)
    for (const design of PRINT_DESIGNS) {
      const { container, unmount } = draw(design)
      expect(cardOf(container).getAttribute('data-print-card')).toBe(design)
      unmount()
    }
  })
})
