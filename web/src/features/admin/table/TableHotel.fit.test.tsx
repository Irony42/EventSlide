import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { LocaleProvider } from '../../../lib/i18n/LocaleProvider'
import { TABLE_OBJECTS, tableFloorCqw } from '../../../lib/print/tableDesigns'
import { auditFit } from '../../../testing/fitAudit'
import { HOTEL } from './TableHotel'
import { TableSheets, type TableContent } from './TableSheet'
import { planObject } from './tableLayout'

/**
 * Every text of every Hôtel face carries the strict fit attributes at its own object's floor
 * (spec 52 §6.2): the floor is in millimetres on paper, so it is a different cqw on each face, and
 * `auditFit` is told which. A face drawn without `data-fit-strict` would be cut silently.
 */
const content: TableContent = {
  title: 'Léa fête ses 40 ans',
  tableLabel: 'Table 4',
  tableMark: '4',
  missions: ['La photo de groupe la plus ridicule', 'Un selfie avec la personne la plus âgée'],
  courses: [{ label: 'Entrée', dishes: ['Velouté', 'Terrine'] }],
  people: [
    {
      key: 'a#0',
      name: 'Claire Dupont',
      first: 'Claire',
      meal: 'Volaille',
      table: '',
      ofGuest: null,
    },
    { key: 'a#1', name: '', first: '', meal: null, table: '2', ofGuest: 'Claire' },
  ],
}

describe.each(TABLE_OBJECTS)('the Hôtel %s face', (object) => {
  it('draws every text with the strict fit at the object’s floor, and no loose text', () => {
    const pages = planObject(object, { missions: 2, people: 2, defisFormat: 'door' })
    const { container } = render(
      <LocaleProvider>
        <TableSheets
          design={HOTEL}
          content={content}
          pages={pages}
          defisFormat="door"
          locale="fr"
          qr={() => <svg />}
          accentHue={270}
          colour="#7a1f33"
          fitKey="t"
          tableLabelOf={(table) => (table === '' ? null : `Table ${table}`)}
        />
      </LocaleProvider>,
    )
    const cards = container.querySelectorAll('[data-print-card]')
    expect(cards.length).toBeGreaterThan(0)
    const floor = tableFloorCqw(object, 'door')
    for (const card of cards) expect(auditFit(card, floor)).toEqual([])
    expect(container.querySelectorAll('[data-text]').length).toBeGreaterThan(0)
  })

  it('refuses a floor higher than the face’s own, so the audit is not a no-op', () => {
    const pages = planObject(object, { missions: 2, people: 2, defisFormat: 'door' })
    const { container } = render(
      <LocaleProvider>
        <TableSheets
          design={HOTEL}
          content={content}
          pages={pages}
          defisFormat="door"
          locale="fr"
          qr={() => <svg />}
          accentHue={270}
          colour="#7a1f33"
          fitKey="t"
          tableLabelOf={() => null}
        />
      </LocaleProvider>,
    )
    const card = container.querySelector('[data-print-card]') as Element
    expect(auditFit(card, 50).some((problem) => problem.kind === 'floor-too-low')).toBe(true)
  })
})

const DESIGN = HOTEL
const FACE = 'door' as const
const MARK_CHECK = 'Table 2'

describe('what the faces say', () => {
  const draw = (object: (typeof TABLE_OBJECTS)[number]) =>
    render(
      <LocaleProvider>
        <TableSheets
          design={DESIGN}
          content={content}
          pages={planObject(object, { missions: 2, people: 2, defisFormat: FACE })}
          defisFormat={FACE}
          locale="fr"
          qr={() => <svg />}
          accentHue={270}
          colour="#c4161c"
          fitKey="t"
          tableLabelOf={(table) => (table === '' ? null : `Table ${table}`)}
        />
      </LocaleProvider>,
    ).container

  it('names the table on a challenge card', () => {
    expect(draw('cartes').textContent).toContain('Table 4')
  })

  it('draws the table mark of the person on the name card (Jeux) or the monogram (Hôtel)', () => {
    expect(draw('places').textContent).toContain(MARK_CHECK)
  })
})
