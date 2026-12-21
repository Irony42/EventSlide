import { afterEach, describe, expect, it, vi } from 'vitest'
import { readTablePreferences } from './tablePreferences'

const NOW = Date.UTC(2026, 11, 21)
const key = 'eventslide.table.fete'
const store = (record: unknown) => window.localStorage.setItem(key, JSON.stringify(record))

afterEach(() => vi.restoreAllMocks())

describe('a stored record is read field by field', () => {
  it('keeps what is valid and drops each field that is not', () => {
    store({
      v: 1,
      savedAt: NOW,
      object: 'chaise',
      collection: 'inconnue',
      panel: 'nulle part',
      view: 'poster',
      colour: 'rouge',
      defisFormat: 'a3',
      language: 'klingon',
      table: 'x'.repeat(40),
      batchFrom: 1.5,
      people: {
        excluded: 'non',
        added: [1, 'Léo'],
        tables: { a: 'x'.repeat(40), b: '3', c: 4 },
        nameForm: 'x',
        mealOnBack: 'oui',
      },
    })
    expect(readTablePreferences('fete', NOW)).toEqual({
      people: { added: ['Léo'], tables: { b: '3' } },
    })
  })

  it('keeps the event colour, an integer batch and the valid choices', () => {
    store({
      v: 1,
      savedAt: NOW,
      colour: 'event',
      batchFrom: 301,
      object: 'service',
      view: 'sheet',
      defisFormat: 'a5',
      language: 'de',
      panel: 'print',
      table: 'Salon',
    })
    expect(readTablePreferences('fete', NOW)).toEqual({
      colour: 'event',
      batchFrom: 301,
      object: 'service',
      view: 'sheet',
      defisFormat: 'a5',
      language: 'de',
      panel: 'print',
      table: 'Salon',
    })
  })

  it('reads nothing from a record of another version, a bad shape or broken JSON', () => {
    store({ v: 2, savedAt: NOW })
    expect(readTablePreferences('fete', NOW)).toEqual({})
    window.localStorage.setItem(key, '7')
    expect(readTablePreferences('fete', NOW)).toEqual({})
    window.localStorage.setItem(key, '{broken')
    expect(readTablePreferences('fete', NOW)).toEqual({})
    store({ v: 1, savedAt: 'hier' })
    expect(readTablePreferences('fete', NOW)).toEqual({})
  })
})
