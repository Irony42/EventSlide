import { afterEach, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import { LocaleProvider } from '../../../lib/i18n/LocaleProvider'
import type { TableObject } from '../../../lib/print/tableDesigns'
import { ESSENTIEL } from './TableEssentiel'
import { TableSheets } from './TableSheet'
import { planObject } from './tableLayout'

afterEach(() => vi.restoreAllMocks())

const sheets = (object: TableObject) => (
  <LocaleProvider>
    <TableSheets
      design={ESSENTIEL}
      content={{
        title: 'Anniversaire de Marie-Charlotte',
        tableLabel: null,
        tableMark: 'M',
        missions: ['La photo de groupe la plus ridicule', 'Un selfie avec la mariée'],
        courses: [{ label: 'Entrée', dishes: ['Velouté', 'Terrine'] }],
        people: [],
      }}
      pages={planObject(object, { missions: 2, people: 0, defisFormat: 'a6' })}
      defisFormat="a6"
      locale="fr"
      qr={() => <svg />}
      accentHue={270}
      colour="#5b3fc4"
      fitKey="same"
      tableLabelOf={() => null}
    />
  </LocaleProvider>
)

/** The texts the hook has not been over: jsdom is told every one overflows, so each must be marked. */
const unfitted = (container: HTMLElement) =>
  [...container.querySelectorAll('[data-fit]')]
    .filter((text) => !text.hasAttribute('data-clipped'))
    .map((text) => text.textContent)

/**
 * The cards and the menu both take one page: nothing but the object changes between them. The new
 * faces must be fitted in the same render, not when a `ResizeObserver` or a print event comes by.
 */
it('fits the texts of the new object when the host changes it, page count unchanged', () => {
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(400)
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(50)
  vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(100)
  const { container, rerender } = render(sheets('cartes'))
  expect(unfitted(container)).toEqual([])

  rerender(sheets('menu'))

  expect(container.querySelectorAll('[data-sheet="menu"] [data-fit]').length).toBeGreaterThan(0)
  expect(unfitted(container)).toEqual([])
})
