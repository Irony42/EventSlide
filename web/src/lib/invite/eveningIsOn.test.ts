import { describe, expect, it } from 'vitest'
import { eveningIsOn } from './eveningIsOn'

const at = (iso: string): number => Date.parse(iso)
const paris = (endsAt: string | null) => ({
  startsAt: '2026-12-06T18:00:00.000Z',
  endsAt,
  timeZone: 'Europe/Paris',
})

describe('eveningIsOn', () => {
  it('is off before the start and on from the start', () => {
    const when = paris('2026-12-07T02:00:00.000Z')
    expect(eveningIsOn(when, at('2026-12-06T17:59:59.999Z'))).toBe(false)
    expect(eveningIsOn(when, at('2026-12-06T18:00:00.000Z'))).toBe(true)
  })

  it('is off from the end', () => {
    const when = paris('2026-12-07T02:00:00.000Z')
    expect(eveningIsOn(when, at('2026-12-07T01:59:59.999Z'))).toBe(true)
    expect(eveningIsOn(when, at('2026-12-07T02:00:00.000Z'))).toBe(false)
  })

  it('runs to the end of the day in the event’s zone when there is no end', () => {
    const when = paris(null)
    // 23:30 in Paris is still the 6th, 00:30 is the 7th.
    expect(eveningIsOn(when, at('2026-12-06T22:30:00.000Z'))).toBe(true)
    expect(eveningIsOn(when, at('2026-12-06T23:30:00.000Z'))).toBe(false)
  })

  it('reads that day in the event’s zone, not the reader’s or UTC’s', () => {
    const tokyo = { startsAt: '2026-12-06T10:00:00.000Z', endsAt: null, timeZone: 'Asia/Tokyo' }
    // 19:00 on the 6th in Tokyo; 14:59 UTC is 23:59 there, 15:00 UTC is the 7th.
    expect(eveningIsOn(tokyo, at('2026-12-06T14:59:00.000Z'))).toBe(true)
    expect(eveningIsOn(tokyo, at('2026-12-06T15:00:00.000Z'))).toBe(false)
  })

  it('is off for an hour that cannot be read', () => {
    expect(eveningIsOn({ ...paris(null), startsAt: 'soon' }, Date.now())).toBe(false)
    expect(eveningIsOn(paris('later'), at('2026-12-06T19:00:00.000Z'))).toBe(false)
    expect(
      eveningIsOn({ ...paris(null), timeZone: 'Nowhere/Land' }, at('2026-12-06T19:00:00.000Z')),
    ).toBe(false)
  })
})
