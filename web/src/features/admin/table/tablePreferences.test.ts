import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  TABLE_PREFERENCES_DAYS,
  peopleSettingsOf,
  readTablePreferences,
  withoutPeople,
  writeTablePreferences,
} from './tablePreferences'

const DAY = 24 * 60 * 60 * 1000
const NOW = Date.UTC(2026, 11, 21)
const key = 'eventslide.table.fete'

afterEach(() => vi.restoreAllMocks())

describe('tablePreferences', () => {
  it('reads back what was written', () => {
    writeTablePreferences(
      'fete',
      {
        object: 'menu',
        collection: 'essentiel',
        colour: '#AA00FF',
        table: '4',
        people: { added: ['Léo'], excluded: ['a#1'], tables: { 'a#0': '3' }, mealOnBack: false },
      },
      NOW,
    )
    expect(readTablePreferences('fete', NOW + DAY)).toEqual({
      object: 'menu',
      collection: 'essentiel',
      colour: '#aa00ff',
      table: '4',
      people: { added: ['Léo'], excluded: ['a#1'], tables: { 'a#0': '3' }, mealOnBack: false },
    })
  })

  it('keeps a record 89 days and forgets it at 91, whatever the constant says', () => {
    writeTablePreferences('fete', { people: { added: ['Léo'] } }, NOW)
    expect(readTablePreferences('fete', NOW + 89 * DAY).people).toBeDefined()
    expect(readTablePreferences('fete', NOW + 91 * DAY)).toEqual({})
  })

  it('forgets a record older than 90 days, and removes it', () => {
    writeTablePreferences('fete', { people: { added: ['Léo'] } }, NOW)
    expect(
      readTablePreferences('fete', NOW + (TABLE_PREFERENCES_DAYS - 1) * DAY).people,
    ).toBeDefined()
    expect(readTablePreferences('fete', NOW + (TABLE_PREFERENCES_DAYS + 1) * DAY)).toEqual({})
    expect(window.localStorage.getItem(key)).toBeNull()
  })

  it('answers the defaults when the storage is blocked, empty or corrupt', () => {
    expect(readTablePreferences('fete', NOW)).toEqual({})
    window.localStorage.setItem(key, '{nope')
    expect(readTablePreferences('fete', NOW)).toEqual({})
    window.localStorage.setItem(key, '[1]')
    expect(readTablePreferences('fete', NOW)).toEqual({})
    window.localStorage.setItem(key, JSON.stringify({ v: 99, savedAt: NOW }))
    expect(readTablePreferences('fete', NOW)).toEqual({})
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(readTablePreferences('fete', NOW)).toEqual({})
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(() => writeTablePreferences('fete', {}, NOW)).not.toThrow()
  })

  it('drops unknown values instead of trusting them', () => {
    window.localStorage.setItem(
      key,
      JSON.stringify({
        v: 1,
        savedAt: NOW,
        object: 'poster',
        collection: 'bistrot',
        panel: 'nope',
        view: 'big',
        colour: 'red',
        defisFormat: 'a3',
        language: 'xx',
        table: 'x'.repeat(19),
        batchFrom: 0,
        people: {
          excluded: [3, 'a#1'],
          tables: { 'a#0': 'x'.repeat(40), 'a#1': '2' },
          nameForm: 'x',
        },
      }),
    )
    expect(readTablePreferences('fete', NOW)).toEqual({
      people: { excluded: ['a#1'], tables: { 'a#1': '2' } },
    })
  })

  it('clears the people and keeps the design with « Vider la liste »', () => {
    const cleared = withoutPeople({ object: 'places', batchFrom: 301, people: { added: ['Léo'] } })
    expect(cleared).toEqual({ object: 'places' })
    expect(peopleSettingsOf(cleared)).toMatchObject({ added: [], excluded: [], nameForm: 'first' })
  })
})
