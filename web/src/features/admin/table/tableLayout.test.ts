import { describe, expect, it } from 'vitest'
import { columnsOf, mixesOrientations, planObject, planPages, sheetSizeOf } from './tableLayout'

const input = { missions: 8, people: 14, defisFormat: 'a6' as const }
const ALL = ['defis', 'cartes', 'menu', 'places'] as const

describe('planObject', () => {
  it('repeats the challenges sheet and the menu on one page', () => {
    expect(planObject('defis', input)).toEqual([
      { object: 'defis', landscape: false, from: 0, count: 4, repeated: true },
    ])
    expect(planObject('defis', { ...input, defisFormat: 'a5' })[0]).toMatchObject({
      landscape: true,
      count: 2,
    })
    expect(planObject('menu', input)[0]).toMatchObject({
      landscape: true,
      count: 3,
      repeated: true,
    })
  })

  it('makes one card for each challenge, nine to a page', () => {
    const pages = planObject('cartes', input)
    expect(pages.map((page) => [page.from, page.count])).toEqual([[0, 8]])
    expect(planObject('cartes', { ...input, missions: 12 }).map((page) => page.count)).toEqual([
      9, 3,
    ])
    expect(planObject('cartes', { ...input, missions: 0 })).toEqual([])
  })

  it('makes one tent card for each person, six to a page, the last page short', () => {
    expect(planObject('places', input).map((page) => page.count)).toEqual([6, 6, 2])
    expect(planObject('places', { ...input, people: 300 })).toHaveLength(50)
    expect(planObject('places', { ...input, people: 0 })).toEqual([])
  })
})

describe("planObject for a collection's own challenges", () => {
  it('puts three door hangers on a landscape page, and one board', () => {
    const input = { missions: 8, people: 0 }
    expect(planObject('defis', { ...input, defisFormat: 'door' })).toEqual([
      { object: 'defis', landscape: true, from: 0, count: 3, repeated: true },
    ])
    expect(planObject('defis', { ...input, defisFormat: 'board' })).toEqual([
      { object: 'defis', landscape: true, from: 0, count: 1, repeated: true },
    ])
  })

  it('lays one column of boards and three of door hangers on the sheet', () => {
    expect(columnsOf('defis', 'board', true)).toBe(1)
    expect(columnsOf('defis', 'door', true)).toBe(3)
  })
})

describe('planPages', () => {
  it('puts the portrait pages of the full service first and the landscape ones after', () => {
    const pages = planPages('service', input, ALL)
    expect(pages.map((page) => page.object)).toEqual([
      'defis',
      'cartes',
      'places',
      'places',
      'places',
      'menu',
    ])
    expect(mixesOrientations(pages)).toBe(true)
    const a5 = planPages('service', { ...input, defisFormat: 'a5' }, ALL)
    expect(a5.map((page) => page.landscape)).toEqual([false, false, false, false, true, true])
    expect(a5.at(-2)?.object).toBe('defis')
  })

  it('gives a moderator the challenges and their cards, whatever was asked', () => {
    const allowed = ['defis', 'cartes'] as const
    expect(planPages('service', input, allowed).map((page) => page.object)).toEqual([
      'defis',
      'cartes',
    ])
    expect(planPages('menu', input, allowed)).toEqual([])
    expect(planPages('places', input, allowed)).toEqual([])
  })

  it('does not mix a single orientation', () => {
    expect(mixesOrientations(planPages('menu', input, ALL))).toBe(false)
    expect(mixesOrientations([])).toBe(false)
  })
})

describe('the sheet', () => {
  it('turns for landscape and counts the columns that fit', () => {
    expect(sheetSizeOf(false)).toEqual({ width: 210, height: 297 })
    expect(sheetSizeOf(true)).toEqual({ width: 297, height: 210 })
    expect(columnsOf('defis', 'a6', false)).toBe(2)
    expect(columnsOf('defis', 'a5', true)).toBe(2)
    expect(columnsOf('cartes', 'a6', false)).toBe(3)
    expect(columnsOf('menu', 'a6', true)).toBe(3)
    expect(columnsOf('places', 'a6', false)).toBe(2)
  })
})
