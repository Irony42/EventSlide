import { describe, expect, it } from 'vitest'
import {
  frameAtOffset,
  IDLE_RECHECK_MS,
  momentAt,
  momentKindOf,
  type LocalReader,
} from './midnightMoment'

/** A machine whose clock is UTC plus `minutes`: the zone is a parameter, never the host's. */
const zone =
  (minutes: number): LocalReader =>
  (ms) => {
    const d = new Date(ms + minutes * 60_000)
    return {
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      day: d.getUTCDate(),
      hour: d.getUTCHours(),
      minute: d.getUTCMinutes(),
      second: d.getUTCSeconds(),
    }
  }

/** The instant at which a machine in `minutes` east of UTC reads the given local date and time. */
const at = (
  minutes: number,
  y: number,
  mo: number,
  d: number,
  h: number,
  mi: number,
  s: number,
  ms = 0,
): number => Date.UTC(y, mo - 1, d, h, mi, s, ms) - minutes * 60_000

const ZONES = [0, 60, -300, 330, 840]

describe('the midnight moment schedule, New Year (minuit, champagne)', () => {
  it.each(ZONES)('is silent at 23:59:49.999 and counts 10 at 23:59:50 (zone %i min)', (z) => {
    const read = zone(z)
    expect(momentAt(at(z, 2026, 12, 31, 23, 59, 49, 999), 'newYear', read).frame).toBeNull()
    const first = momentAt(at(z, 2026, 12, 31, 23, 59, 50), 'newYear', read).frame
    expect(first).toMatchObject({ step: 'countdown', digit: 10, year: 2027 })
  })

  it.each(ZONES)('counts 9, 1, then wishes the new year at 00:00:00 (zone %i min)', (z) => {
    const read = zone(z)
    expect(momentAt(at(z, 2026, 12, 31, 23, 59, 51), 'newYear', read).frame?.digit).toBe(9)
    expect(momentAt(at(z, 2026, 12, 31, 23, 59, 59, 999), 'newYear', read).frame?.digit).toBe(1)
    const midnight = momentAt(at(z, 2027, 1, 1, 0, 0, 0), 'newYear', read).frame
    expect(midnight).toMatchObject({ step: 'greeting', year: 2027, sinceGreetingMs: 0 })
  })

  it('shows the greeting for 20 s: the last millisecond in, the next one out', () => {
    const read = zone(0)
    const last = momentAt(at(0, 2027, 1, 1, 0, 0, 19, 999), 'newYear', read).frame
    expect(last).toMatchObject({ step: 'greeting', year: 2027, nextChangeMs: 1 })
    expect(momentAt(at(0, 2027, 1, 1, 0, 0, 20), 'newYear', read).frame).toBeNull()
  })

  it('says how long until the frame changes, and when to wake before the window', () => {
    const read = zone(0)
    expect(momentAt(at(0, 2026, 12, 31, 23, 59, 50, 250), 'newYear', read).wakeInMs).toBe(750)
    expect(momentAt(at(0, 2026, 12, 31, 20, 0, 0), 'newYear', read).wakeInMs).toBe(IDLE_RECHECK_MS)
    expect(momentAt(at(0, 2026, 12, 31, 23, 55, 0), 'newYear', read).wakeInMs).toBe(290_000)
    expect(momentAt(at(0, 2026, 12, 31, 23, 59, 40), 'newYear', read).wakeInMs).toBe(10_000)
  })

  it('plays on no other date', () => {
    const read = zone(0)
    expect(momentAt(at(0, 2026, 12, 30, 23, 59, 55), 'newYear', read).frame).toBeNull()
    expect(momentAt(at(0, 2026, 6, 15, 0, 0, 1), 'newYear', read).frame).toBeNull()
    expect(momentAt(at(0, 2027, 1, 2, 0, 0, 1), 'newYear', read).frame).toBeNull()
    expect(momentAt(at(0, 2026, 12, 24, 23, 59, 58), 'newYear', read).frame).toBeNull()
  })

  it('wishes the year that begins, whichever year the machine is in', () => {
    const read = zone(0)
    expect(momentAt(at(0, 2031, 12, 31, 23, 59, 55), 'newYear', read).frame?.year).toBe(2032)
    expect(momentAt(at(0, 2032, 1, 1, 0, 0, 3), 'newYear', read).frame?.year).toBe(2032)
  })

  it('reads the machine’s own midnight, not UTC’s: 23:59:50 UTC is nothing in Tokyo', () => {
    const instant = at(0, 2026, 12, 31, 23, 59, 55)
    expect(momentAt(instant, 'newYear', zone(0)).frame).not.toBeNull()
    expect(momentAt(instant, 'newYear', zone(540)).frame).toBeNull()
  })
})

describe('the midnight moment schedule, Christmas Eve (veillee, flocons)', () => {
  it('is silent at 23:59:56, shows the clock from 23:59:57 and greets at 25/12 00:00', () => {
    const read = zone(0)
    expect(momentAt(at(0, 2026, 12, 24, 23, 59, 56, 999), 'christmas', read).frame).toBeNull()
    expect(momentAt(at(0, 2026, 12, 24, 23, 59, 57), 'christmas', read).frame).toMatchObject({
      step: 'clock',
      clock: '23:59:57',
    })
    expect(momentAt(at(0, 2026, 12, 24, 23, 59, 59, 500), 'christmas', read).frame?.clock).toBe(
      '23:59:59',
    )
    expect(momentAt(at(0, 2026, 12, 25, 0, 0, 0), 'christmas', read).frame).toMatchObject({
      step: 'greeting',
      sinceGreetingMs: 0,
    })
  })

  it('greets for 15 s, then nothing', () => {
    const read = zone(0)
    expect(momentAt(at(0, 2026, 12, 25, 0, 0, 14, 999), 'christmas', read).frame).not.toBeNull()
    expect(momentAt(at(0, 2026, 12, 25, 0, 0, 15), 'christmas', read).frame).toBeNull()
  })

  it('plays on no other date, and not on New Year’s night', () => {
    const read = zone(0)
    expect(momentAt(at(0, 2026, 12, 25, 23, 59, 58), 'christmas', read).frame).toBeNull()
    expect(momentAt(at(0, 2026, 12, 31, 23, 59, 55), 'christmas', read).frame).toBeNull()
  })
})

describe('frameAtOffset and momentKindOf', () => {
  it('rounds the countdown up so 1 lasts until midnight', () => {
    expect(frameAtOffset('newYear', -1, 2027)?.digit).toBe(1)
    expect(frameAtOffset('newYear', -1000, 2027)?.digit).toBe(1)
    expect(frameAtOffset('newYear', -1001, 2027)?.digit).toBe(2)
    expect(frameAtOffset('newYear', -10_001, 2027)).toBeNull()
  })

  it('gives each festive ambiance its moment and no other any', () => {
    // The nine « wahou » ambiances have no moment (the moments of their mock-ups are a later pass).
    for (const key of [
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
      expect(momentKindOf(key)).toBeNull()
    expect(momentKindOf('minuit')).toBe('newYear')
    expect(momentKindOf('champagne')).toBe('newYear')
    expect(momentKindOf('veillee')).toBe('christmas')
    expect(momentKindOf('flocons')).toBe('christmas')
    expect(momentKindOf('guinguette')).toBeNull()
    expect(momentKindOf(undefined)).toBeNull()
  })
})
