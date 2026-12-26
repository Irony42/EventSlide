import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { LocaleOverride, LocaleProvider } from '../../../lib/i18n/LocaleProvider'
import { TABLE_COLLECTIONS, tableFaceOf } from '../../../lib/print/tableDesigns'
import { BISTROT } from './TableBistrot'
import { ESSENTIEL } from './TableEssentiel'
import { HOTEL } from './TableHotel'
import { JEUX } from './TableJeux'
import { LIGNE } from './TableLigne'
import { MARCHE } from './TableMarche'
import type { TableCollectionRegistry } from './tableCollections'

const DESIGNS: TableCollectionRegistry = {
  essentiel: ESSENTIEL,
  bistrot: BISTROT,
  ligne: LIGNE,
  jeux: JEUX,
  marche: MARCHE,
  hotel: HOTEL,
}

const TITLE = 'Noces de Marie-Charlotte & Jean-Christophe'

const common = (object: 'defis' | 'cartes' | 'menu') => {
  const face = tableFaceOf(object)
  return {
    measure: {
      widthMm: face.widthMm,
      heightMm: face.heightMm,
      qrShare: face.qrShare,
      floorCqw: 2.4,
    },
    qr: <svg data-qr="" />,
    mark: '4',
  }
}

/** Every time the title is printed, each of its hyphenated words is in an element of its own. */
const splitTitles = (container: HTMLElement): { titles: number; whole: number } => {
  const holders = [...container.querySelectorAll('*')].filter(
    (element) =>
      (element.textContent ?? '').includes(TITLE) &&
      ![...element.children].some((child) => (child.textContent ?? '').includes(TITLE)),
  )
  const whole = holders.filter((holder) => {
    const spans = [...holder.querySelectorAll('span')].map((span) =>
      span.textContent?.replace(/,$/, ''),
    )
    return spans.includes('Marie-Charlotte') && spans.includes('Jean-Christophe')
  })
  return { titles: holders.length, whole: whole.length }
}

describe('a hyphenated word of the evening’s name stays on one line, in every collection', () => {
  it.each(TABLE_COLLECTIONS)('%s', (collection) => {
    const design = DESIGNS[collection]
    const { container } = render(
      <LocaleProvider>
        <LocaleOverride locale="fr">
          <design.Defis
            {...common('defis')}
            title={TITLE}
            tableLabel="Table 4"
            missions={['Un selfie']}
          />
          <design.Carte
            {...common('cartes')}
            title={TITLE}
            tableLabel="Table 4"
            prompt="Un selfie"
            number={1}
            total={1}
          />
          <design.Menu {...common('menu')} title={TITLE} courses={[]} />
        </LocaleOverride>
      </LocaleProvider>,
    )
    const { titles, whole } = splitTitles(container)
    expect(titles).toBeGreaterThan(0)
    expect(whole).toBe(titles)
  })
})
