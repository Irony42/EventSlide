import { describe, expect, it } from 'vitest'
import { CARD_MOMENTS_MAX, cardMomentsOf, programmeOf } from './programme'

/** Saturday 12 December 2026, 15:00 in Paris: late enough in UTC that a careless day would slip. */
const WHEN = {
  startsAt: '2026-12-12T14:00:00.000Z',
  endsAt: null,
  timeZone: 'Europe/Paris',
  startTimeKnown: true,
}
const LATE = {
  startsAt: '2026-12-12T23:30:00.000Z',
  endsAt: null,
  timeZone: 'Europe/Paris',
  startTimeKnown: true,
}

const CEREMONY = { id: 'aaaaaaaa', label: 'Cérémonie', time: '15:00', place: 'Mairie de Nantes' }
const DINNER = { id: 'bbbbbbbb', label: 'Dîner', time: '19:30' }
const BRUNCH = { id: 'cccccccc', label: 'Brunch', day: 1, time: '11:00' }

describe('programmeOf', () => {
  it('is empty when no moment has an hour or a place: the names alone are the form’s', () => {
    expect(programmeOf([{ id: 'aaaaaaaa', label: 'Dîner' }], WHEN, 'fr', null)).toEqual([])
    expect(programmeOf([], WHEN, 'fr', null)).toEqual([])
  })

  it('says each hour the French way, with the place and its directions, and no day on one day', () => {
    expect(programmeOf([CEREMONY, DINNER], WHEN, 'fr', null)).toEqual([
      {
        id: 'aaaaaaaa',
        label: 'Cérémonie',
        day: null,
        time: '15 h',
        place: 'Mairie de Nantes',
        directions: 'https://www.openstreetmap.org/search?query=Mairie%20de%20Nantes',
      },
      { id: 'bbbbbbbb', label: 'Dîner', day: null, time: '19 h 30', place: null, directions: null },
    ])
  })

  it('names the day of every line once the programme spans more than one', () => {
    const lines = programmeOf([CEREMONY, BRUNCH], WHEN, 'fr', null)
    expect(lines.map((line) => line.day)).toEqual(['samedi 12 décembre', 'dimanche 13 décembre'])
  })

  it('writes the first of a month « 1er » in French, as the rest of the invitation does', () => {
    // Thursday 31 December 2026, 20:00 in Paris: the brunch the next day is the 1st of January.
    const EVE = {
      startsAt: '2026-12-31T19:00:00.000Z',
      endsAt: null,
      timeZone: 'Europe/Paris',
      startTimeKnown: true,
    }
    const lines = programmeOf([CEREMONY, BRUNCH], EVE, 'fr', null)
    expect(lines.map((line) => line.day)).toEqual(['jeudi 31 décembre', 'vendredi 1er janvier'])
    expect(programmeOf([CEREMONY, BRUNCH], EVE, 'en', null)[1]?.day).not.toContain('1er')
  })

  it('counts the days from the first day in the invitation’s zone, not in UTC', () => {
    // 23:30 UTC on the 12th is already the 13th in Paris.
    expect(programmeOf([BRUNCH], LATE, 'fr', null)[0]?.day).toBe('lundi 14 décembre')
  })

  it('shows a household only the moments it is invited to', () => {
    const lines = programmeOf([CEREMONY, DINNER, BRUNCH], WHEN, 'fr', ['bbbbbbbb'])
    expect(lines.map((line) => line.label)).toEqual(['Dîner'])
  })

  it('writes the hour the language’s own way elsewhere', () => {
    expect(programmeOf([DINNER], WHEN, 'en', null)[0]?.time).toBe('7:30 PM')
    expect(programmeOf([{ ...DINNER, time: '19:00' }], WHEN, 'de', null)[0]?.time).toBe('19 Uhr')
  })
})

describe('programmeOf, the day said once', () => {
  it('names a day only above its first moment', () => {
    const lines = programmeOf([CEREMONY, DINNER, BRUNCH], WHEN, 'fr', null)
    expect(lines.map((line) => line.day)).toEqual([
      'samedi 12 décembre',
      null,
      'dimanche 13 décembre',
    ])
  })
})

describe('cardMomentsOf', () => {
  it('is programmeOf’s: empty for the names alone, and a household’s own moments only', () => {
    expect(cardMomentsOf([{ id: 'aaaaaaaa', label: 'Dîner' }], WHEN, 'fr', null)).toEqual([])
    expect(cardMomentsOf([CEREMONY, DINNER], WHEN, 'fr', ['bbbbbbbb'])).toEqual([
      { when: '19 h 30', label: 'Dîner' },
    ])
  })

  it('says the hour on one day, and the weekday once the programme spans days', () => {
    expect(cardMomentsOf([CEREMONY, DINNER], WHEN, 'fr', null)).toEqual([
      { when: '15 h', label: 'Cérémonie' },
      { when: '19 h 30', label: 'Dîner' },
    ])
    const days = cardMomentsOf([CEREMONY, BRUNCH], WHEN, 'fr', null)
    expect(days.map((moment) => moment.when)).toEqual(['Sam.', 'Dim.'])
  })

  it('keeps four lines at most', () => {
    const many = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, index) => ({
      id: id.repeat(8),
      label: `M${id}`,
      time: `${8 + index}:00`,
    }))
    expect(cardMomentsOf(many, WHEN, 'fr', null)).toHaveLength(CARD_MOMENTS_MAX)
  })
})
