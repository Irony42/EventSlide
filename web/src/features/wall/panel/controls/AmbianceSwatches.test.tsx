import { describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AmbianceSwatches, type AmbianceSwatchesProps } from './AmbianceSwatches'
import { fr } from '../../../../lib/i18n/fr'
import { renderWithProviders } from '../../../../testing/renderWithProviders'

/** The wall panel's swatches and their « Hors saison » group; the day is injected. */

const DECEMBER = new Date(2026, 11, 11, 12)
const JUNE = new Date(2026, 5, 20, 12)
const names = fr.admin.themeAmbianceNames
const summaryText = (count: number) => fr.admin.appearance.outOfSeasonSummary(count)

const renderSwatches = (props: Partial<AmbianceSwatchesProps> = {}) => {
  const onChange = vi.fn()
  renderWithProviders(
    <AmbianceSwatches value="guinguette" on={DECEMBER} onChange={onChange} {...props} />,
  )
  return onChange
}

const group = () => document.querySelector<HTMLDetailsElement>('details')
const valuesIn = (element: HTMLElement) =>
  within(element)
    .getAllByRole('radio', { hidden: true })
    .map((radio) => radio.closest('label')?.textContent ?? '')

describe('AmbianceSwatches, by season', () => {
  it('folds the out-of-season swatches into a closed group after the others', () => {
    renderSwatches()

    const details = group() as HTMLDetailsElement
    expect(details.open).toBe(false)
    expect(within(details).getByText(summaryText(2))).toBeVisible()
    expect(valuesIn(details).map((text) => text.replace('Aa', ''))).toEqual([
      names.billetdoux,
      names.sortilege,
    ])
    expect(details.contains(screen.getByRole('radio', { name: names.veillee }))).toBe(false)
  })

  it('keeps the group open when the current ambiance becomes an in-season one', () => {
    const onChange = vi.fn()
    const { rerender } = renderWithProviders(
      <AmbianceSwatches value="sortilege" on={DECEMBER} onChange={onChange} />,
    )
    expect(group()?.open).toBe(true)

    rerender(<AmbianceSwatches value="guinguette" on={DECEMBER} onChange={onChange} />)

    expect(group()?.open).toBe(true)
  })

  it('opens the group while the current ambiance is out of season, and it keeps that choice checked', () => {
    renderSwatches({ value: 'sortilege' })

    expect(group()?.open).toBe(true)
    expect(screen.getByRole('radio', { name: names.sortilege })).toBeChecked()
  })

  it('lists « Sur mesure » only while it is current, outside the group', () => {
    renderSwatches({ value: 'custom' })

    expect(screen.getByRole('radio', { name: names.custom })).toBeDisabled()
    expect(group()?.contains(screen.getByRole('radio', { name: names.custom }))).toBe(false)
  })

  it('still reports a choice made inside the group', async () => {
    const onChange = renderSwatches()

    await userEvent.click(within(group() as HTMLElement).getByText(summaryText(2)))
    await userEvent.click(screen.getByRole('radio', { name: names.sortilege }))

    expect(onChange).toHaveBeenCalledWith('sortilege')
  })

  it('lets the host fold an open group', async () => {
    renderSwatches({ value: 'sortilege' })

    await userEvent.click(within(group() as HTMLElement).getByText(summaryText(2)))

    expect(group()?.open).toBe(false)
  })

  it('keeps every swatch in one radio group', () => {
    renderSwatches({ on: JUNE })

    const radios = Array.from(document.querySelectorAll<HTMLInputElement>('input[type="radio"]'))
    expect(new Set(radios.map((radio) => radio.name)).size).toBe(1)
    expect(radios.length).toBe(13)
  })
})

describe('AmbianceSwatches, the « De saison » group', () => {
  const labels = () =>
    screen
      .getAllByRole('radio', { hidden: true })
      .map((radio) => radio.closest('label')?.textContent?.replace('Aa', '') ?? '')

  it('puts the in-season swatches first, then the year-round ones, then the folded group', () => {
    renderSwatches({ on: DECEMBER })

    expect(labels()).toEqual([
      names.veillee,
      names.flocons,
      names.minuit,
      names.champagne,
      names.eventslide,
      names.guinguette,
      names.riviera,
      names.champs,
      names.bivouac,
      names.cabaret,
      names.noces,
      names.billetdoux,
      names.sortilege,
    ])
    expect(screen.getByText(fr.admin.appearance.seasonalTitle)).toBeVisible()
    expect(screen.getByText(fr.admin.appearance.yearRoundTitle)).toBeVisible()
  })

  it('lists « Sur mesure » after the year-round ones while it is the current one', () => {
    renderSwatches({ value: 'custom', on: DECEMBER })

    const all = labels()
    expect(all.indexOf(names.custom)).toBeGreaterThan(all.indexOf(names.champagne))
    expect(all.indexOf(names.custom)).toBeLessThan(all.indexOf(names.billetdoux))
  })

  it('shows no heading when nothing is in season', () => {
    renderSwatches({ on: JUNE })

    expect(screen.queryByText(fr.admin.appearance.seasonalTitle)).toBeNull()
    expect(labels()[0]).toBe(names.eventslide)
  })
})
