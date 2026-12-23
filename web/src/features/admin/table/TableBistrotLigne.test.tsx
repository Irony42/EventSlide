import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { LocaleOverride, LocaleProvider } from '../../../lib/i18n/LocaleProvider'
import { fr } from '../../../lib/i18n/fr'
import { SUPPORTED_LOCALES, type Locale } from '../../../lib/i18n/locale'
import { translationsFor } from '../../../lib/i18n/translations'
import { tableFaceOf } from '../../../lib/print/tableDesigns'
import { BISTROT } from './TableBistrot'
import { LIGNE } from './TableLigne'
import type { FaceMeasure } from './tableCollections'

const NBSP = String.fromCharCode(160)

const measureOf = (object: 'defis' | 'cartes' | 'menu' | 'places'): FaceMeasure => {
  const face = tableFaceOf(object)
  return { widthMm: face.widthMm, heightMm: face.heightMm, qrShare: face.qrShare, floorCqw: 2.4 }
}
const common = (object: 'defis' | 'cartes' | 'menu' | 'places', mark: string) => ({
  measure: measureOf(object),
  qr: <svg data-qr="" />,
  mark,
})
const inFrench = (ui: React.ReactElement) => (
  <LocaleProvider>
    <LocaleOverride locale="fr">{ui}</LocaleOverride>
  </LocaleProvider>
)
const inLocale = (ui: React.ReactElement) => render(inFrench(ui))

describe('Ligne', () => {
  it('names the menu line after the table when it is a number', () => {
    inLocale(<LIGNE.Menu {...common('menu', '4')} title="Soirée" courses={[]} />)
    expect(screen.getByText(fr.printKit.tableKit.ligne.menuLine(4))).toBeInTheDocument()
  })

  it('falls back to the meal line when the mark is an initial', () => {
    inLocale(<LIGNE.Menu {...common('menu', 'L')} title="Soirée" courses={[]} />)
    expect(screen.getByText(fr.printKit.tableKit.ligne.menuLineNameless)).toBeInTheDocument()
  })

  it('draws the table of a name card in its own cartouche, and none without one', () => {
    const person = {
      key: 'a#0',
      name: 'Claire Dupont',
      first: 'Claire',
      meal: null,
      table: '',
      ofGuest: null,
    }
    const { container, rerender } = inLocale(
      <LIGNE.PlaceFront {...common('places', '4')} person={person} tableLabel="Table 4" />,
    )
    expect(screen.getByText('Table 4')).toBeInTheDocument()
    rerender(
      inFrench(<LIGNE.PlaceFront {...common('places', '4')} person={person} tableLabel={null} />),
    )
    expect(container.textContent).not.toContain('Table 4')
  })

  it('shows the station number of a card in a badge', () => {
    inLocale(
      <LIGNE.Carte
        {...common('cartes', '4')}
        title="T"
        tableLabel={null}
        prompt="Un selfie"
        number={3}
        total={8}
      />,
    )
    expect(screen.getByText(fr.printKit.tableKit.ligne.station(3, 8))).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument()
  })
})

/** The ring of the loyalty card's stamp: its text, with plain spaces, and the elements that set it. */
const ringIn = (locale: Locale, tableLabel: string | null) => {
  const { container, unmount } = render(
    <LocaleProvider>
      <LocaleOverride locale={locale}>
        <BISTROT.Defis
          {...common('defis', 'L')}
          title="Soirée"
          tableLabel={tableLabel}
          missions={['Un selfie']}
        />
      </LocaleOverride>
    </LocaleProvider>,
  )
  const path = container.querySelector('textPath') as SVGTextPathElement
  const raw = path.textContent
  const drawn = container.querySelector('path[id^="ring-"]')?.getAttribute('d') ?? ''
  const ring = {
    raw,
    text: raw.replaceAll(NBSP, ' '),
    path,
    line: path.closest('text') as SVGTextElement,
    /** The length of the circle drawn, from the radius of its arcs. */
    circle: 2 * Math.PI * Number(/a(\d+)/.exec(drawn)?.[1]),
  }
  unmount()
  return ring
}

/** What is turned round the seal: the words, the table when there is one, and a dot after each. */
const phraseOf = (locale: Locale, tableLabel: string | null): string =>
  [translationsFor(locale).printKit.tableKit.bistrot.stampWords, tableLabel]
    .filter((part) => part !== null)
    .map((part) => `${part} · `)
    .join('')

/** How many whole phrases the ring is made of; `null` when one of them is cut. */
const turnsOf = (locale: Locale, tableLabel: string | null): number | null => {
  const phrase = phraseOf(locale, tableLabel)
  const { text } = ringIn(locale, tableLabel)
  const turns = Math.round(text.length / phrase.length)
  return text === phrase.repeat(turns) ? turns : null
}

describe('the ring of the Bistrot stamp', () => {
  it.each(SUPPORTED_LOCALES)('is made of whole phrases only (%s)', (locale) => {
    const labels = [
      null,
      'A',
      'Famille B',
      'Table des mariés A',
      ...Array.from({ length: 99 }, (_, at) =>
        translationsFor(locale).printKit.table(String(at + 1)),
      ),
    ]
    const cut = labels.filter((label) => turnsOf(locale, label) === null)
    expect(cut).toEqual([])
  })

  it('turns the words as often as their length asks, so the letters are neither packed nor lost', () => {
    const turns = SUPPORTED_LOCALES.map((locale) => [locale, turnsOf(locale, null)])
    expect(Object.fromEntries(turns)).toEqual({ fr: 2, de: 3, en: 2, es: 3, it: 2, nl: 2, pt: 3 })
  })

  it.each(SUPPORTED_LOCALES)('is the same on every numbered table of an evening (%s)', (locale) => {
    const turns = Array.from({ length: 99 }, (_, at) =>
      turnsOf(locale, translationsFor(locale).printKit.table(String(at + 1))),
    )
    expect(new Set(turns)).toEqual(new Set([2]))
  })

  it('turns a long table once', () => {
    expect(turnsOf('fr', 'Table des mariés A')).toBe(1)
  })

  it('counts the room the letters take, not their number', () => {
    // Seven letters each: two turns of the first fit the ring, two of the others would not.
    expect(turnsOf('fr', 'famille')).toBe(2)
    expect(turnsOf('fr', 'MAMMMMM')).toBe(1)
    expect(turnsOf('fr', '%@&#%@#')).toBe(1)
    expect(turnsOf('fr', 'テーブル一二三')).toBe(1)
  })

  it('counts an accent typed apart from its letter as no letter at all', () => {
    const table = 'Été à Évian'
    expect(turnsOf('pt', table.normalize('NFD'))).toBe(turnsOf('pt', table.normalize('NFC')))
  })

  it('still turns once when the phrase is more than twice as long as the ring', () => {
    expect(turnsOf('fr', '新'.repeat(40))).toBe(1)
  })

  it('narrows the letters of a phrase wider than the ring, instead of laying them over each other', () => {
    expect(ringIn('fr', '新郎新婦のテーブル新郎新婦のテーブル').path).toHaveAttribute(
      'lengthAdjust',
      'spacingAndGlyphs',
    )
    // These fit by their spacing alone, so their letters keep their shape.
    for (const table of ['W'.repeat(18), 'Стол молодожёнов 1'])
      expect(ringIn('fr', table).path).toHaveAttribute('lengthAdjust', 'spacing')
  })

  it('closes on itself: as long as its circle, and its last space is not dropped by SVG', () => {
    const { raw, path, line, circle } = ringIn('fr', null)
    expect(raw.endsWith(`·${NBSP}`)).toBe(true)
    // On both: Firefox reads the length on `text` only, WebKit on `textPath` only.
    expect(Number(path.getAttribute('textLength'))).toBeCloseTo(circle, 1)
    expect(line.getAttribute('textLength')).toBe(path.getAttribute('textLength'))
    expect(line.getAttribute('lengthAdjust')).toBe(path.getAttribute('lengthAdjust'))
  })
})

describe('Bistrot', () => {
  it('turns the table and the mark round the stamp of the loyalty card', () => {
    const { container } = inLocale(
      <BISTROT.Defis
        {...common('defis', 'L')}
        title="Soirée"
        tableLabel="Table 4"
        missions={['Un selfie']}
      />,
    )
    const ring = container.querySelector('textPath')?.textContent ?? ''
    expect(ring).toContain(fr.printKit.tableKit.bistrot.stampWords)
    expect(ring).toContain('Table 4')
    expect(container.querySelector('svg text:last-of-type')?.textContent).toBe('L')
  })

  it('prints the chosen dish on the back of the matchbook, and nothing without one', () => {
    const person = {
      key: 'a#0',
      name: 'Claire',
      first: 'Claire',
      meal: 'Volaille',
      table: '',
      ofGuest: null,
    }
    const { container, rerender } = inLocale(
      <BISTROT.PlaceBack {...common('places', 'C')} person={person} tableLabel={null} />,
    )
    expect(screen.getByText(fr.printKit.tableKit.bistrot.tonight('Volaille'))).toBeInTheDocument()
    rerender(
      inFrench(
        <BISTROT.PlaceBack
          {...common('places', 'C')}
          person={{ ...person, meal: null }}
          tableLabel={null}
        />,
      ),
    )
    expect(container.textContent).not.toContain(fr.printKit.tableKit.bistrot.tonight('').trim())
  })
})
