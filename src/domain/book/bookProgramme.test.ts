import { describe, expect, it } from 'vitest'
import type { RsvpMoment } from '../guestRsvps/rsvpForm'
import {
  matchProgramme,
  PROGRAMME_WINDOW_MS,
  programmeLabelsOf,
  programmeSlotsOf,
} from './bookProgramme'
import { MINUTE } from './testing/bookFixtures'

const moment = (over: Partial<RsvpMoment> & { id: string }): RsvpMoment => ({
  label: 'Cérémonie',
  ...over,
})

const PARIS = 'Europe/Paris'
/** Saturday 13 June 2026, 20:00 in Paris (18:00 UTC). */
const STARTS = new Date(Date.UTC(2026, 5, 13, 18, 0))

describe('programmeSlotsOf', () => {
  it('reads time on the invitation’s wall clock, on its first day when day is absent', () => {
    const slots = programmeSlotsOf({ startsAt: STARTS, timeZone: PARIS }, [
      moment({ id: 'aaaaaaaa', time: '19:30' }),
    ])
    expect(slots).toEqual([{ id: 'aaaaaaaa', atMs: Date.UTC(2026, 5, 13, 17, 30) }])
  })

  it('counts day from the first local day: 1 is the next day', () => {
    const slots = programmeSlotsOf({ startsAt: STARTS, timeZone: PARIS }, [
      moment({ id: 'aaaaaaaa', day: 1, time: '10:00' }),
    ])
    expect(slots[0]!.atMs).toBe(Date.UTC(2026, 5, 14, 8, 0))
  })

  it('takes the first day from the local date, not the UTC one', () => {
    // 22:30 UTC on the 13th is 00:30 on the 14th in Paris: the invitation's first day is the 14th.
    const late = new Date(Date.UTC(2026, 5, 13, 22, 30))
    const slots = programmeSlotsOf({ startsAt: late, timeZone: PARIS }, [
      moment({ id: 'aaaaaaaa', time: '12:00' }),
    ])
    expect(slots[0]!.atMs).toBe(Date.UTC(2026, 5, 14, 10, 0))
  })

  it('settles a day whose clocks change (29 March 2026 in Paris)', () => {
    const slots = programmeSlotsOf(
      { startsAt: new Date(Date.UTC(2026, 2, 29, 8, 0)), timeZone: PARIS },
      [moment({ id: 'aaaaaaaa', time: '12:00' })],
    )
    expect(slots[0]!.atMs).toBe(Date.UTC(2026, 2, 29, 10, 0))
  })

  it('leaves out a moment with no time, and everything when the invitation has no start or zone', () => {
    const moments = [moment({ id: 'aaaaaaaa' }), moment({ id: 'bbbbbbbb', time: '21:00' })]
    expect(
      programmeSlotsOf({ startsAt: STARTS, timeZone: PARIS }, moments).map((s) => s.id),
    ).toEqual(['bbbbbbbb'])
    expect(programmeSlotsOf({ startsAt: null, timeZone: PARIS }, moments)).toEqual([])
    expect(programmeSlotsOf({ startsAt: STARTS, timeZone: null }, moments)).toEqual([])
    expect(programmeSlotsOf(null, moments)).toEqual([])
  })

  it('leaves out a time that is not HH:MM (a tolerant read can hand one over)', () => {
    expect(
      programmeSlotsOf({ startsAt: STARTS, timeZone: PARIS }, [
        moment({ id: 'aaaaaaaa', time: '7pm' }),
      ]),
    ).toEqual([])
  })
})

describe('programmeLabelsOf', () => {
  it('keeps the label and the place, made safe to draw', () => {
    const labels = programmeLabelsOf([
      moment({ id: 'aaaaaaaa', label: 'Cérémonie 💍', place: 'Salle des fêtes' }),
      moment({ id: 'bbbbbbbb', label: 'Dîner' }),
    ])
    expect(labels.get('aaaaaaaa')).toEqual({ label: 'Cérémonie', place: 'Salle des fêtes' })
    expect(labels.get('bbbbbbbb')).toEqual({ label: 'Dîner', place: null })
  })

  it('leaves out a label that is empty once safe or longer than 40 characters', () => {
    const labels = programmeLabelsOf([
      moment({ id: 'aaaaaaaa', label: '💍💍' }),
      moment({ id: 'bbbbbbbb', label: 'x'.repeat(41) }),
      moment({ id: 'cccccccc', label: 'x'.repeat(40) }),
    ])
    expect([...labels.keys()]).toEqual(['cccccccc'])
  })

  it('drops a place that is empty once safe', () => {
    expect(
      programmeLabelsOf([moment({ id: 'aaaaaaaa', place: '💍' })]).get('aaaaaaaa')?.place,
    ).toBeNull()
  })
})

describe('matchProgramme', () => {
  const at = (minutes: number): number => Date.UTC(2026, 5, 13, 18, 0) + minutes * MINUTE
  const slot = (id: string, minutes: number) => ({ id, atMs: at(minutes) })

  it('names a chapter that starts within 30 minutes of a moment, before or after, boundary included', () => {
    expect(PROGRAMME_WINDOW_MS).toBe(30 * MINUTE)
    expect(matchProgramme([at(30)], [slot('a', 0)])).toEqual(['a'])
    expect(matchProgramme([at(-30)], [slot('a', 0)])).toEqual(['a'])
    expect(matchProgramme([at(31)], [slot('a', 0)])).toEqual([null])
    expect(matchProgramme([at(-31)], [slot('a', 0)])).toEqual([null])
  })

  it('gives a moment to one chapter, the closest, and a chapter one moment', () => {
    expect(matchProgramme([at(-20), at(5)], [slot('a', 0)])).toEqual([null, 'a'])
    expect(matchProgramme([at(0)], [slot('a', 20), slot('b', 5)])).toEqual(['b'])
  })

  it('settles ties for the earlier moment of the list, then the earlier chapter', () => {
    expect(matchProgramme([at(10)], [slot('a', 0), slot('b', 20)])).toEqual(['a'])
    expect(matchProgramme([at(-10), at(10)], [slot('a', 0)])).toEqual(['a', null])
  })

  it('is empty-handed without moments', () => {
    expect(matchProgramme([at(0), at(90)], [])).toEqual([null, null])
  })
})
