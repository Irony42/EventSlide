import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { LocaleOverride, LocaleProvider } from '../../../lib/i18n/LocaleProvider'
import { fr } from '../../../lib/i18n/fr'
import { tableFaceOf } from '../../../lib/print/tableDesigns'
import { BISTROT } from './TableBistrot'
import { LIGNE } from './TableLigne'
import type { FaceMeasure } from './tableCollections'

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
    expect(ring.length).toBe(52)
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
