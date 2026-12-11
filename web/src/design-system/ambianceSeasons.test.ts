import { describe, expect, it } from 'vitest'
import {
  AMBIANCE_SEASONS,
  isAmbianceInSeason,
  type PlainAmbiance,
  seasonReferenceDate,
  splitBySeason,
} from './ambianceSeasons'
import { THEME_AMBIANCES } from './eventTheme'

/** A local calendar day: months are 1-based here, as they are written in the table. */
const day = (year: number, month: number, date: number): Date => new Date(year, month - 1, date, 12)

describe('isAmbianceInSeason', () => {
  type Ymd = readonly [number, number, number]
  const edges: ReadonlyArray<readonly [PlainAmbiance, Ymd, Ymd, Ymd, Ymd]> = [
    // [ambiance, last day out before, first day in, last day in, first day out after]
    ['veillee', [2026, 11, 14], [2026, 11, 15], [2027, 1, 6], [2027, 1, 7]],
    ['flocons', [2026, 11, 14], [2026, 11, 15], [2027, 2, 28], [2027, 3, 1]],
    ['minuit', [2026, 11, 30], [2026, 12, 1], [2027, 1, 31], [2027, 2, 1]],
    ['billetdoux', [2027, 1, 14], [2027, 1, 15], [2027, 2, 20], [2027, 2, 21]],
    ['sortilege', [2026, 9, 30], [2026, 10, 1], [2026, 11, 7], [2026, 11, 8]],
  ]

  it.each(edges)(
    '%s: the day before is out, first and last day are in, the day after is out',
    (ambiance, before, first, last, after) => {
      expect(isAmbianceInSeason(ambiance, day(...(before as Ymd)))).toBe(false)
      expect(isAmbianceInSeason(ambiance, day(...(first as Ymd)))).toBe(true)
      expect(isAmbianceInSeason(ambiance, day(...(last as Ymd)))).toBe(true)
      expect(isAmbianceInSeason(ambiance, day(...(after as Ymd)))).toBe(false)
    },
  )

  it('has a window for exactly the six seasonal ambiances', () => {
    expect(Object.keys(AMBIANCE_SEASONS).sort()).toEqual([
      'billetdoux',
      'champagne',
      'flocons',
      'minuit',
      'sortilege',
      'veillee',
    ])
  })

  it('runs over the year end: 31 December and 1 January are both in Noël en famille', () => {
    expect(isAmbianceInSeason('veillee', day(2026, 12, 31))).toBe(true)
    expect(isAmbianceInSeason('veillee', day(2027, 1, 1))).toBe(true)
    expect(isAmbianceInSeason('veillee', day(2026, 7, 1))).toBe(false)
  })

  it('holds 29 February in a leap year for Noël, fête d’hiver, and ends on 28 February otherwise', () => {
    expect(isAmbianceInSeason('flocons', day(2028, 2, 28))).toBe(true)
    expect(isAmbianceInSeason('flocons', day(2028, 2, 29))).toBe(true)
    expect(isAmbianceInSeason('flocons', day(2028, 3, 1))).toBe(false)
    expect(isAmbianceInSeason('flocons', day(2027, 2, 28))).toBe(true)
    expect(isAmbianceInSeason('flocons', day(2027, 3, 1))).toBe(false)
  })

  it('keeps every other ambiance, Sur mesure included, and Champagne in season all year', () => {
    const yearRound = [
      ...THEME_AMBIANCES.filter((ambiance) => !(ambiance in AMBIANCE_SEASONS)),
      'champagne' as const,
    ]
    expect(yearRound).toContain('custom')
    for (let month = 1; month <= 12; month++) {
      for (const ambiance of yearRound) {
        expect(isAmbianceInSeason(ambiance, day(2026, month, 15)), `${ambiance} ${month}`).toBe(
          true,
        )
      }
    }
  })
})

describe('splitBySeason', () => {
  it('splits a list in three and keeps the given order in each part', () => {
    const { seasonal, yearRound, outOfSeason } = splitBySeason(THEME_AMBIANCES, day(2026, 12, 11))

    expect(seasonal).toEqual(['veillee', 'flocons', 'minuit', 'champagne'])
    expect(outOfSeason).toEqual(['billetdoux', 'sortilege'])
    expect(yearRound).toEqual([
      'eventslide',
      'guinguette',
      'riviera',
      'champs',
      'bivouac',
      'cabaret',
      'noces',
      'custom',
    ])
  })

  it('puts Champagne first at New Year and among the year-round ones the rest of the year, never folded', () => {
    const where = (month: number, date: number) => {
      const split = splitBySeason(['champagne'], day(2026, month, date))
      return split.seasonal.length
        ? 'seasonal'
        : split.yearRound.length
          ? 'yearRound'
          : 'outOfSeason'
    }
    expect(where(11, 30)).toBe('yearRound')
    expect(where(12, 1)).toBe('seasonal')
    expect(where(1, 31)).toBe('seasonal')
    expect(where(2, 1)).toBe('yearRound')
    expect(where(7, 14)).toBe('yearRound')
  })

  it('moves the ambiances of the season to the front on their own day', () => {
    expect(splitBySeason(THEME_AMBIANCES, day(2026, 10, 31)).seasonal).toEqual(['sortilege'])
    expect(splitBySeason(THEME_AMBIANCES, day(2027, 2, 14)).seasonal).toEqual([
      'flocons',
      'billetdoux',
    ])
  })

  it('has nothing seasonal in the summer, which is when the « De saison » group is not shown', () => {
    const { seasonal, outOfSeason } = splitBySeason(THEME_AMBIANCES, day(2026, 7, 14))

    expect(seasonal).toEqual([])
    expect(outOfSeason).toHaveLength(5)
  })

  it('never calls the ambiances without a season seasonal, nor « custom »', () => {
    const { seasonal, outOfSeason } = splitBySeason(
      ['eventslide', 'champagne', 'custom'],
      day(2026, 6, 1),
    )

    expect(seasonal).toEqual([])
    expect(outOfSeason).toEqual([])
  })

  it('always has an ambiance out of season on any day of the year, so the pickers always show the group', () => {
    // Sortilège (1 Oct - 7 Nov) and Billet doux (15 Jan - 20 Feb) never overlap, so one is always
    // out. The pickers' « n = 0, no group » branch is a guard on this table, not a reachable state.
    for (let offset = 0; offset < 366; offset++) {
      const date = new Date(2028, 0, 1 + offset, 12)
      expect(
        splitBySeason(THEME_AMBIANCES, date).outOfSeason.length,
        date.toDateString(),
      ).toBeGreaterThan(0)
    }
  })
})

describe('seasonReferenceDate', () => {
  const now = day(2026, 12, 11)

  it('is the event’s own date when it has one', () => {
    expect(seasonReferenceDate('2027-10-31T12:00:00.000Z', now).toISOString()).toBe(
      '2027-10-31T12:00:00.000Z',
    )
  })

  it('is today when the event has no date, or an unreadable one', () => {
    expect(seasonReferenceDate(null, now)).toBe(now)
    expect(seasonReferenceDate(undefined, now)).toBe(now)
    expect(seasonReferenceDate('not a date', now)).toBe(now)
  })
})
