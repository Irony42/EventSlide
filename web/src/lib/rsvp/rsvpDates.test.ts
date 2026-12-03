import { describe, expect, it } from 'vitest'
import { dateOf, dayOf } from './rsvpDates'

describe('the days of the replies', () => {
  it('writes the first of the month as « 1er » in French, in the party’s zone', () => {
    expect(dateOf('2026-12-01T12:00:00.000Z', 'fr', 'Europe/Paris')).toBe('1er décembre 2026')
    expect(dateOf('2026-11-30T23:30:00.000Z', 'fr', 'Europe/Paris')).toBe('1er décembre 2026')
    expect(dateOf('2026-12-01T12:00:00.000Z', 'en', 'Europe/Paris')).toBe('December 1, 2026')
  })

  it('writes a calendar day the same way', () => {
    expect(dayOf('2026-12-01', 'fr')).toBe('1er décembre 2026')
    expect(dayOf('2026-12-11', 'fr')).toBe('11 décembre 2026')
    expect(dayOf('2026-12-01', 'de')).not.toMatch(/1er/u)
  })
})
