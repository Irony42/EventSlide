import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SeasonalAmbiancePicker, type SeasonalAmbiancePickerProps } from './SeasonalAmbiancePicker'
import { fr } from '../../../lib/i18n/fr'
import { renderWithProviders } from '../../../testing/renderWithProviders'

/** The create form's in-season row. The day is injected: nothing here reads the clock. */

const DECEMBER = new Date(2026, 11, 11, 12)
const FEBRUARY = new Date(2027, 1, 14, 12)
const JUNE = new Date(2026, 5, 20, 12)
const names = fr.admin.themeAmbianceNames

const renderRow = (props: Partial<SeasonalAmbiancePickerProps> = {}) => {
  const onChange = vi.fn()
  renderWithProviders(
    <SeasonalAmbiancePicker
      value={null}
      disabled={false}
      on={DECEMBER}
      onChange={onChange}
      {...props}
    />,
  )
  return onChange
}

const values = () =>
  screen.getAllByRole('radio', { hidden: true }).map((radio) => radio.getAttribute('value'))

describe('SeasonalAmbiancePicker', () => {
  it('offers the ambiances in season in December, after the option that keeps the usual one', () => {
    renderRow()

    expect(screen.getByRole('group', { name: fr.admin.seasonalAmbianceTitle })).toBeVisible()
    expect(values()).toEqual(['', 'veillee', 'flocons', 'minuit', 'champagne'])
    expect(screen.getByRole('radio', { name: fr.admin.seasonalAmbianceNone })).toBeChecked()
  })

  it('offers Billet doux in February and Sortilège in October, and only the ones in season', () => {
    renderRow({ on: FEBRUARY })
    expect(values()).toEqual(['', 'flocons', 'billetdoux'])
  })

  it('shows only Sortilège in the autumn', () => {
    renderRow({ on: new Date(2026, 9, 20, 12) })
    expect(values()).toEqual(['', 'sortilege'])
  })

  it('is absent when no ambiance is in season', () => {
    renderRow({ on: JUNE })

    expect(screen.queryByRole('group', { name: fr.admin.seasonalAmbianceTitle })).toBeNull()
    expect(screen.queryAllByRole('radio')).toHaveLength(0)
  })

  it('reports the picked ambiance and the way back', async () => {
    const onChange = renderRow({ value: 'minuit' })

    expect(screen.getByRole('radio', { name: names.minuit })).toBeChecked()

    await userEvent.click(screen.getByRole('radio', { name: names.veillee }))
    expect(onChange).toHaveBeenLastCalledWith('veillee')

    await userEvent.click(screen.getByRole('radio', { name: fr.admin.seasonalAmbianceNone }))
    expect(onChange).toHaveBeenLastCalledWith(null)
  })

  it('wears each ambiance on its picture without re-theming the form', () => {
    renderRow()

    const picture = document.querySelector('[data-event-ambiance="veillee"]')
    expect(picture).not.toBeNull()
    expect(picture?.getAttribute('data-template-preview')).toBe('ambiance-card')
  })

  it('cannot be changed while the form is busy', () => {
    renderRow({ disabled: true })

    for (const radio of screen.getAllByRole('radio', { hidden: true })) expect(radio).toBeDisabled()
  })
})
