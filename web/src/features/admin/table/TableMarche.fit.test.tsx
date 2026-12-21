import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { LocaleProvider } from '../../../lib/i18n/LocaleProvider'
import { TABLE_OBJECTS, tableFloorCqw } from '../../../lib/print/tableDesigns'
import { auditFit } from '../../../testing/fitAudit'
import { MARCHE } from './TableMarche'
import { TableSheets, type TableContent } from './TableSheet'
import { planObject } from './tableLayout'

/**
 * Every text of every Marché face carries the strict fit attributes at its own object's floor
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

describe.each(TABLE_OBJECTS)('the Marché %s face', (object) => {
  it('draws every text with the strict fit at the object’s floor, and no loose text', () => {
    const pages = planObject(object, { missions: 2, people: 2, defisFormat: 'a6' })
    const { container } = render(
      <LocaleProvider>
        <TableSheets
          design={MARCHE}
          content={content}
          pages={pages}
          defisFormat="a6"
          locale="fr"
          qr={() => <svg />}
          accentHue={270}
          colour="#5b3fc4"
          fitKey="t"
          tableLabelOf={(table) => (table === '' ? null : `Table ${table}`)}
        />
      </LocaleProvider>,
    )
    const cards = container.querySelectorAll('[data-print-card]')
    expect(cards.length).toBeGreaterThan(0)
    const floor = tableFloorCqw(object, 'a6')
    for (const card of cards) expect(auditFit(card, floor)).toEqual([])
    expect(container.querySelectorAll('[data-text]').length).toBeGreaterThan(0)
  })

  it('refuses a floor higher than the face’s own, so the audit is not a no-op', () => {
    const pages = planObject(object, { missions: 2, people: 2, defisFormat: 'a6' })
    const { container } = render(
      <LocaleProvider>
        <TableSheets
          design={MARCHE}
          content={content}
          pages={pages}
          defisFormat="a6"
          locale="fr"
          qr={() => <svg />}
          accentHue={270}
          colour="#5b3fc4"
          fitKey="t"
          tableLabelOf={() => null}
        />
      </LocaleProvider>,
    )
    const card = container.querySelector('[data-print-card]') as Element
    expect(auditFit(card, 50).some((problem) => problem.kind === 'floor-too-low')).toBe(true)
  })
})

describe('the Marché hand lettering', () => {
  const draw = (people: TableContent['people'], courses: TableContent['courses']) => {
    const pages = planObject('places', { missions: 2, people: people.length, defisFormat: 'a6' })
    return render(
      <LocaleProvider>
        <TableSheets
          design={MARCHE}
          content={{ ...content, people, courses }}
          pages={pages}
          defisFormat="a6"
          locale="fr"
          qr={() => <svg />}
          accentHue={270}
          colour="#bf3a2b"
          fitKey="t"
          tableLabelOf={() => null}
        />
      </LocaleProvider>,
    ).container
  }

  it('sets a name the Latin faces cannot draw whole in Source Serif 4', () => {
    const polish = {
      key: 'p#0',
      name: 'Łukasz Żółć',
      first: 'Łukasz',
      meal: 'Борщ',
      table: '',
      ofGuest: null,
    }
    const container = draw([polish], [])
    const plain = [...container.querySelectorAll<HTMLElement>('[data-text]')]
      .filter((element) => /plain/.test(element.className))
      .map((element) => element.textContent)
    expect(plain.some((text) => text?.includes('Łukasz Żółć'))).toBe(true)
    expect(plain.some((text) => text?.includes('Борщ'))).toBe(true)
  })

  it('keeps French names in the hand-lettered faces', () => {
    const container = draw([content.people[0] as TableContent['people'][number]], [])
    const plain = [...container.querySelectorAll('[data-text]')].filter((element) =>
      /plain/.test(element.className),
    )
    expect(plain).toEqual([])
  })

  it('sets every host text the Latin faces cannot draw whole in Source Serif 4', () => {
    const odd = {
      ...content,
      title: 'Łódź',
      tableLabel: 'Стол 4',
      missions: ['Анна и Łukasz'],
      courses: [{ label: 'Закуска', dishes: ['Борщ'] }],
    }
    const render1 = (object: 'defis' | 'menu' | 'places') => {
      const pages = planObject(object, { missions: 1, people: 1, defisFormat: 'a6' })
      return render(
        <LocaleProvider>
          <TableSheets
            design={MARCHE}
            content={{
              ...odd,
              people: [{ ...(content.people[0] as TableContent['people'][number]), table: '4' }],
            }}
            pages={pages}
            defisFormat="a6"
            locale="fr"
            qr={() => <svg />}
            accentHue={270}
            colour="#bf3a2b"
            fitKey="t"
            tableLabelOf={() => 'Стол 4'}
          />
        </LocaleProvider>,
      ).container
    }
    const plainTexts = (container: HTMLElement) =>
      [...container.querySelectorAll<HTMLElement>('*')]
        .filter((element) => /plain/.test(element.className))
        .map((element) => element.textContent ?? '')
    const defis = plainTexts(render1('defis'))
    expect(defis.some((t) => t.includes('Стол 4'))).toBe(true)
    expect(defis.some((t) => t.includes('Анна'))).toBe(true)
    expect(plainTexts(render1('menu')).some((t) => t.includes('Закуска'))).toBe(true)
    expect(plainTexts(render1('places')).some((t) => t.includes('Стол 4'))).toBe(true)
  })

  it('draws ruled blanks for a menu with no course yet', () => {
    const pages = planObject('menu', { missions: 1, people: 1, defisFormat: 'a6' })
    const { container } = render(
      <LocaleProvider>
        <TableSheets
          design={MARCHE}
          content={{ ...content, courses: [] }}
          pages={pages}
          defisFormat="a6"
          locale="fr"
          qr={() => <svg />}
          accentHue={270}
          colour="#bf3a2b"
          fitKey="t"
          tableLabelOf={() => null}
        />
      </LocaleProvider>,
    )
    expect(
      container.querySelectorAll('[data-table-face="menu"] [aria-hidden="true"] > span').length,
    ).toBeGreaterThanOrEqual(4)
  })

  it('stitches the print language’s word on the menu', () => {
    const pages = planObject('menu', { missions: 2, people: 2, defisFormat: 'a6' })
    const { getAllByRole } = render(
      <LocaleProvider>
        <TableSheets
          design={MARCHE}
          content={content}
          pages={pages}
          defisFormat="a6"
          locale="de"
          qr={() => <svg />}
          accentHue={270}
          colour="#bf3a2b"
          fitKey="t"
          tableLabelOf={() => null}
        />
      </LocaleProvider>,
    )
    expect(getAllByRole('img', { name: 'Speisekarte' }).length).toBeGreaterThan(0)
  })
})
