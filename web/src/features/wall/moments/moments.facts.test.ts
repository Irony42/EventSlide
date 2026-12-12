import { describe, expect, it } from 'vitest'
import { MOMENTS } from '../../../lib/wallMoments'
import { SHOOTING_STARS } from './feu'
import { HALLOWEEN_CLOCK, HALLOWEEN_MIDNIGHT_MS } from './halloween'
import { PETAL_BANDS } from './maries'
import { ROAD_STREAKS } from './sante'
import { PENNANTS } from './tournee'
import { VALENTINE_MIDNIGHT_MS } from './valentine'
import { SCRIPTS } from '.'

describe('what the mock-ups fix in the moments', () => {
  it('has one script for each moment that is not the midnight pair', () => {
    expect(Object.keys(SCRIPTS).sort()).toEqual([
      'feu',
      'halloween',
      'maries',
      'rideau',
      'sante',
      'tournee',
      'valentine',
    ])
  })

  it('hangs 21 pennants, runs 16 road streaks and shoots 8 stars at most', () => {
    expect([PENNANTS, ROAD_STREAKS, SHOOTING_STARS]).toEqual([21, 16, 8])
  })

  it('keeps the wall’s centre clear of petals: two side bands only', () => {
    expect(PETAL_BANDS).toHaveLength(2)
    for (const [from, to] of PETAL_BANDS) {
      expect(from).toBeGreaterThanOrEqual(0)
      expect(to).toBeLessThanOrEqual(1)
      expect(to <= 0.3 || from >= 0.7).toBe(true)
    }
  })

  it('counts Halloween’s clock down to midnight at the end of the lead, and Saint-Valentin’s opens there too', () => {
    expect(HALLOWEEN_CLOCK.map((face) => face.text)).toEqual([
      '23:59:56',
      '23:59:57',
      '23:59:58',
      '23:59:59',
      '00:00:00',
    ])
    expect(HALLOWEEN_CLOCK.map((face) => face.atMs)).toEqual([0, 500, 1500, 2500, 3500])
    expect(HALLOWEEN_CLOCK[0]).toEqual({ atMs: 0, text: '23:59:56' })
    expect(HALLOWEEN_CLOCK.at(-1)).toEqual({ atMs: HALLOWEEN_MIDNIGHT_MS, text: '00:00:00' })
    expect(HALLOWEEN_MIDNIGHT_MS).toBe(MOMENTS.halloween.leadMs)
    expect(VALENTINE_MIDNIGHT_MS).toBe(MOMENTS.valentine.leadMs)
  })
})
