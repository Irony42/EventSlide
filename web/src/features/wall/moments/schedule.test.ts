import { describe, expect, it } from 'vitest'
import { IDLE_RECHECK_MS, type LocalReader } from '../midnightMoment'
import { dateWindowAt, hostWindowAt } from './schedule'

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
const at = (
  minutes: number,
  y: number,
  mo: number,
  d: number,
  h: number,
  mi: number,
  s: number,
  ms = 0,
) => Date.UTC(y, mo - 1, d, h, mi, s, ms) - minutes * 60_000

describe.each([0, 60, -300, 840])('a date moment, zone %i min', (z) => {
  const read = zone(z)
  it('Halloween opens 3.5 s before the midnight that ends 31/10 and runs 16.5 s', () => {
    expect(dateWindowAt(at(z, 2026, 10, 31, 23, 59, 56, 499), 'halloween', read).window).toBeNull()
    const first = dateWindowAt(at(z, 2026, 10, 31, 23, 59, 56, 500), 'halloween', read)
    expect(first.window).toEqual({
      kind: 'halloween',
      startMs: at(z, 2026, 10, 31, 23, 59, 56, 500),
      lengthMs: 16_500,
    })
    expect(first.wakeInMs).toBe(16_500)
    expect(dateWindowAt(at(z, 2026, 11, 1, 0, 0, 12, 999), 'halloween', read).window).not.toBeNull()
    expect(dateWindowAt(at(z, 2026, 11, 1, 0, 0, 13), 'halloween', read).window).toBeNull()
  })

  it('Saint-Valentin runs 15.5 s around the midnight that ends 14/02', () => {
    expect(
      dateWindowAt(at(z, 2027, 2, 14, 23, 59, 56, 500), 'valentine', read).window?.lengthMs,
    ).toBe(15_500)
    expect(dateWindowAt(at(z, 2027, 2, 15, 0, 0, 11, 999), 'valentine', read).window).not.toBeNull()
    expect(dateWindowAt(at(z, 2027, 2, 15, 0, 0, 12), 'valentine', read).window).toBeNull()
  })

  it('joins mid-way: the start is where it began, not where this screen woke up', () => {
    const now = at(z, 2026, 11, 1, 0, 0, 6)
    expect(dateWindowAt(now, 'halloween', read).window?.startMs).toBe(now - 9_500)
  })

  it('plays on no other date, and says when to look again', () => {
    expect(dateWindowAt(at(z, 2026, 10, 30, 23, 59, 58), 'halloween', read).window).toBeNull()
    expect(dateWindowAt(at(z, 2026, 2, 14, 23, 59, 58), 'halloween', read).window).toBeNull()
    expect(dateWindowAt(at(z, 2026, 10, 31, 20, 0, 0), 'halloween', read).wakeInMs).toBe(
      IDLE_RECHECK_MS,
    )
    expect(dateWindowAt(at(z, 2026, 10, 31, 23, 59, 50), 'halloween', read).wakeInMs).toBe(6_500)
  })
})

describe('a host moment', () => {
  const NOW = 1_800_000_000_000
  const iso = (ms: number) => new Date(ms).toISOString()
  const moment = (over = {}) => ({
    kind: 'maries',
    startedAt: iso(NOW - 3_000),
    until: iso(NOW + 15_000),
    ...over,
  })

  it('plays from the remote’s instant, joining where the room is', () => {
    const schedule = hostWindowAt('noces', moment(), NOW)
    expect(schedule.window).toEqual({ kind: 'maries', startMs: NOW - 3_000, lengthMs: 18_000 })
    expect(schedule.wakeInMs).toBe(15_000)
  })

  it('is over at its deadline itself, and when the host cut it (null)', () => {
    expect(hostWindowAt('noces', moment(), NOW + 15_000 - 1).window).not.toBeNull()
    expect(hostWindowAt('noces', moment(), NOW + 15_000).window).toBeNull()
    expect(hostWindowAt('noces', null, NOW).window).toBeNull()
    expect(hostWindowAt('noces', undefined, NOW).window).toBeNull()
  })

  it('plays nothing for another ambiance’s kind, an ambiance without one, or an unreadable instant', () => {
    expect(hostWindowAt('cabaret', moment(), NOW).window).toBeNull()
    expect(hostWindowAt('eventslide', moment(), NOW).window).toBeNull()
    expect(hostWindowAt('sortilege', moment({ kind: 'halloween' }), NOW).window).toBeNull()
    expect(hostWindowAt('noces', moment({ until: 'later' }), NOW).window).toBeNull()
  })

  it('never outlasts its own deadline when the host started it a few seconds short', () => {
    expect(hostWindowAt('noces', moment({ until: iso(NOW + 2_000) }), NOW).window?.lengthMs).toBe(
      5_000,
    )
  })
})
