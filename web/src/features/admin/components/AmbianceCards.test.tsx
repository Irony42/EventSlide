import { describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AmbianceCards, type AmbianceCardsProps } from './AmbianceCards'
import { fr } from '../../../lib/i18n/fr'
import { renderWithProviders } from '../../../testing/renderWithProviders'

/**
 * The ambiance cards and their « Hors saison » group. The day is injected: nothing here depends on
 * the date the suite runs on.
 */

const DECEMBER = new Date(2026, 11, 11, 12) // Halloween and Billet doux are out of season
const OCTOBER = new Date(2026, 9, 20, 12) // Sortilège in season; the Noël ones and Minuit are out
const JUNE = new Date(2026, 5, 20, 12) // all five seasonal ambiances are out
const names = fr.admin.themeAmbianceNames

const renderCards = (props: Partial<AmbianceCardsProps> = {}) => {
  const onChange = vi.fn()
  renderWithProviders(
    <AmbianceCards
      value="guinguette"
      disabled={false}
      customAmbiancePath="/custom"
      on={DECEMBER}
      onChange={onChange}
      {...props}
    />,
  )
  return onChange
}

const group = () => document.querySelector<HTMLDetailsElement>('details')

describe('AmbianceCards, by season', () => {
  it('folds the out-of-season ambiances into a closed « Hors saison » group after the others', () => {
    renderCards()

    const details = group()
    expect(details).not.toBeNull()
    expect(details?.open).toBe(false)
    expect(
      within(details as HTMLElement).getByText(fr.admin.appearance.outOfSeasonSummary(2)),
    ).toBeVisible()
    const inside = within(details as HTMLElement).getAllByRole('radio', { hidden: true })
    expect(inside.map((radio) => radio.getAttribute('value'))).toEqual(['billetdoux', 'sortilege'])
    // In season stay where they are, outside the group, and « Sur mesure » stays before it.
    expect(screen.getByRole('radio', { name: names.veillee })).not.toBeNull()
    expect(details?.contains(screen.getByRole('radio', { name: names.veillee }))).toBe(false)
    const custom = screen.getByRole('link', { name: new RegExp(names.custom) })
    expect(custom.compareDocumentPosition(details as HTMLElement)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
  })

  it('judges the season on the day it is given', () => {
    renderCards({ on: OCTOBER })

    const inside = within(group() as HTMLElement)
      .getAllByRole('radio', { hidden: true })
      .map((radio) => radio.getAttribute('value'))
    expect(inside).toEqual(['veillee', 'flocons', 'minuit', 'billetdoux'])
    expect(group()?.contains(screen.getByRole('radio', { name: names.sortilege }))).toBe(false)
  })

  it('opens the group while the event wears one of its ambiances', () => {
    renderCards({ value: 'sortilege' })

    expect(group()?.open).toBe(true)
    expect(screen.getByRole('radio', { name: names.sortilege })).toBeChecked()
  })

  it('keeps the group open when the host picks an in-season card from inside it', () => {
    const onChange = vi.fn()
    const props = {
      disabled: false,
      customAmbiancePath: '/custom',
      on: DECEMBER,
      onChange,
    }
    const { rerender } = renderWithProviders(<AmbianceCards value="sortilege" {...props} />)
    expect(group()?.open).toBe(true)

    rerender(<AmbianceCards value="guinguette" {...props} />)

    expect(group()?.open).toBe(true)
  })

  it('lets the host fold a group that opened because of the current choice', async () => {
    renderCards({ value: 'sortilege' })

    await userEvent.click(
      within(group() as HTMLElement).getByText(fr.admin.appearance.outOfSeasonSummary(2)),
    )
    expect(group()?.open).toBe(false)
  })

  it('opens on a click and still reports a choice made inside the group', async () => {
    const onChange = renderCards()

    await userEvent.click(
      within(group() as HTMLElement).getByText(fr.admin.appearance.outOfSeasonSummary(2)),
    )
    expect(group()?.open).toBe(true)
    await userEvent.click(screen.getByRole('radio', { name: names.sortilege }))

    expect(onChange).toHaveBeenCalledWith('sortilege')
  })

  it('keeps every card in one radio group', () => {
    renderCards({ on: JUNE })

    const radios = Array.from(document.querySelectorAll<HTMLInputElement>('input[type="radio"]'))
    expect(radios.length).toBe(13)
    expect(new Set(radios.map((radio) => radio.name)).size).toBe(1)
    expect(radios[0]?.closest('fieldset')).toBe(group()?.closest('fieldset'))
  })

  it('has a real summary the keyboard can reach', async () => {
    renderCards()

    await userEvent.tab()
    const summary = document.querySelector('summary')
    // The first stop is a radio of the grid; the summary is reachable by tabbing on.
    for (let i = 0; i < 40 && document.activeElement !== summary; i++) await userEvent.tab()
    expect(document.activeElement).toBe(summary)
  })
})

describe('AmbianceCards, the « De saison » group', () => {
  const radios = () =>
    screen.getAllByRole('radio', { hidden: true }).map((radio) => radio.getAttribute('value'))

  it('puts the in-season ambiances first, then the year-round ones, then the folded group', () => {
    renderCards({ on: DECEMBER })

    expect(radios()).toEqual([
      'veillee',
      'flocons',
      'minuit',
      'champagne',
      'eventslide',
      'guinguette',
      'riviera',
      'champs',
      'bivouac',
      'cabaret',
      'noces',
      'billetdoux',
      'sortilege',
    ])
    expect(screen.getByText(fr.admin.appearance.seasonalTitle)).toBeVisible()
    expect(screen.getByText(fr.admin.appearance.yearRoundTitle)).toBeVisible()
  })

  it('keeps one radio group, in the same fieldset', () => {
    renderCards({ on: DECEMBER })

    expect(document.querySelectorAll('fieldset')).toHaveLength(1)
    const groupNames = new Set(
      screen.getAllByRole('radio', { hidden: true }).map((radio) => radio.getAttribute('name')),
    )
    expect(groupNames.size).toBe(1)
  })

  it('leads with the ambiance of the season it is judged on', () => {
    renderCards({ on: OCTOBER })

    expect(radios().slice(0, 2)).toEqual(['sortilege', 'eventslide'])
  })

  it('shows neither heading when nothing is in season', () => {
    renderCards({ on: JUNE })

    expect(screen.queryByText(fr.admin.appearance.seasonalTitle)).toBeNull()
    expect(screen.queryByText(fr.admin.appearance.yearRoundTitle)).toBeNull()
    expect(radios()[0]).toBe('eventslide')
  })
})
