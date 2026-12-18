import { describe, expect, it } from 'vitest'
import { aSiteStats } from '../../../testing/aSiteStats'
import {
  bucketBounds,
  heatSummary,
  busiestDay,
  calloutLanguage,
  capitalized,
  changeView,
  clipDuration,
  dailyColumns,
  guestLanguagesCounted,
  guestsAgainstHosts,
  heatGrid,
  hourLabels,
  languageRows,
  ratingOf,
  ratio,
  roundedRatio,
  smallShare,
} from './instanceFigures'

/** The figures behind the instance-statistics sections. Ring 1 of the web app: pure functions, no render. */

describe('ratio', () => {
  it('is a share of a whole, and nothing to say when there is no whole', () => {
    expect(ratio(1, 4)).toBe(0.25)
    expect(ratio(3, 0)).toBeNull()
    expect(roundedRatio(9_412, 19_240, 1)).toBe(0.5)
    expect(roundedRatio(1, 3, 2)).toBe(0.33)
    expect(roundedRatio(1, 0, 2)).toBeNull()
  })
})

describe('changeView', () => {
  it('keeps the direction and the size of a move, and says nothing for all time', () => {
    expect(changeView({ previous: 10, percent: 18, direction: 'up' })).toEqual({
      direction: 'up',
      percent: 18,
    })
    expect(changeView({ previous: 0, percent: null, direction: 'up' })?.percent).toBeNull()
    expect(changeView(null)).toBeNull()
    expect(changeView(undefined)).toBeNull()
  })
})

describe('clipDuration', () => {
  it('splits seconds into whole hours and minutes', () => {
    expect(clipDuration(11_520)).toEqual({ hours: 3, minutes: 12 })
    expect(clipDuration(59)).toEqual({ hours: 0, minutes: 0 })
  })
})

describe('languageRows', () => {
  it('lists the languages that have a count, largest first, ties in the app’s order', () => {
    const rows = languageRows({ fr: 5, en: 9, de: 5, es: 0, it: 0, nl: 1, pt: 0 })

    expect(rows).toEqual([
      { key: 'en', value: 9 },
      { key: 'fr', value: 5 },
      { key: 'de', value: 5 },
      { key: 'nl', value: 1 },
    ])
  })

  it('is empty when nobody is counted', () => {
    expect(languageRows({ fr: 0, en: 0, de: 0, es: 0, it: 0, nl: 0, pt: 0 })).toEqual([])
  })
})

describe('guestsAgainstHosts', () => {
  const { languages } = aSiteStats()

  it('sets the share of the guests who read a language against the hosts who write it', () => {
    const pair = guestsAgainstHosts(languages, 'en')

    expect(pair?.hosts).toBe(4)
    expect(pair?.hostsTotal).toBe(41)
    expect(pair?.guestShare).toBeCloseTo(410 / 2_930, 5)
  })

  it('has nothing to say while the guests have not been counted, or when there are none', () => {
    expect(guestsAgainstHosts({ ...languages, guests: null }, 'en')).toBeNull()
    const none = { fr: 0, en: 0, de: 0, es: 0, it: 0, nl: 0, pt: 0 }
    expect(guestsAgainstHosts({ ...languages, guests: none }, 'en')).toBeNull()
  })

  it('knows whether the guests were ever counted', () => {
    expect(guestLanguagesCounted(languages)).toBe(true)
    expect(guestLanguagesCounted({ ...languages, guests: null })).toBe(false)
  })
})

describe('heatGrid', () => {
  it('places each cell by weekday and hour, in media per hour', () => {
    const grid = heatGrid(aSiteStats().heatmap)

    expect(grid).toHaveLength(7)
    expect(grid[0]).toHaveLength(24)
    expect(grid[5]?.[22]).toBe(12.5)
    expect(grid[0]?.[19]).toBe(1.2)
    expect(grid[0]?.[3]).toBe(0)
  })

  it('ignores a cell outside the grid and fills what is missing with zero', () => {
    const grid = heatGrid([
      { weekday: 9, hour: 1, average100: 500 },
      { weekday: 0, hour: 30, average100: 500 },
    ])

    expect(grid.flat().every((value) => value === 0)).toBe(true)
  })

  it('labels one hour in three', () => {
    const labels = hourLabels()

    expect(labels).toHaveLength(24)
    expect(labels.filter((label) => label !== '')).toEqual([
      '0',
      '3',
      '6',
      '9',
      '12',
      '15',
      '18',
      '21',
    ])
  })
})

describe('dailyColumns', () => {
  const daily = Array.from({ length: 30 }, (_, index) => ({
    day: `2026-11-${String(index + 1).padStart(2, '0')}T00:00:00.000Z`,
    photos: index,
    clips: 1,
  }))

  it('makes a column of photos and clips per day, and labels about six of them', () => {
    const columns = dailyColumns(daily, (iso) => iso.slice(8, 10))

    expect(columns).toHaveLength(30)
    expect(columns[3]?.values).toEqual([3, 1])
    expect(columns[3]?.label).toBe('04')
    expect(columns.filter((column) => column.axisLabel !== undefined)).toHaveLength(6)
    expect(columns[0]?.axisLabel).toBe('01')
  })

  it('puts a shorter date under the columns than in their tooltip', () => {
    const columns = dailyColumns(
      daily.slice(0, 2),
      (iso) => `long ${iso.slice(8, 10)}`,
      (iso) => `short ${iso.slice(8, 10)}`,
    )

    expect(columns.map((column) => column.label)).toEqual(['long 01', 'long 02'])
    expect(columns.map((column) => column.axisLabel)).toEqual(['short 01', 'short 02'])
  })

  it('labels every column of a short series', () => {
    const columns = dailyColumns(daily.slice(0, 3), (iso) => iso.slice(8, 10))

    expect(columns.map((column) => column.axisLabel)).toEqual(['01', '02', '03'])
  })
})

describe('busiestDay', () => {
  it('is the day with the most media, or nothing when no media came', () => {
    expect(busiestDay(aSiteStats().daily)).toEqual({
      day: '2026-12-15T23:00:00.000Z',
      total: 1_241,
    })
    expect(busiestDay([{ day: '2026-12-01T00:00:00.000Z', photos: 0, clips: 0 }])).toBeNull()
    expect(busiestDay([])).toBeNull()
  })
})

describe('bucketBounds', () => {
  it('reads both ends of a bucket, and an open end as null', () => {
    expect(bucketBounds('1-49')).toEqual({ from: 1, to: 49 })
    expect(bucketBounds('1000+')).toEqual({ from: 1000, to: null })
    expect(bucketBounds('150+')).toEqual({ from: 150, to: null })
  })

  it('answers nothing for a bucket it does not know how to read', () => {
    for (const bucket of ['', 'abc', '1-', '-5', '1-2-3', '10++', 'x+']) {
      expect(bucketBounds(bucket), bucket).toBeNull()
    }
  })
})

describe('smallShare and ratingOf', () => {
  it('gives the share of small evenings, and a rating out of five', () => {
    expect(smallShare({ events: 22, of: 23 })).toBeCloseTo(0.9565, 3)
    expect(smallShare({ events: 0, of: 0 })).toBeNull()
    expect(ratingOf(46)).toBe(4.6)
    expect(ratingOf(null)).toBeNull()
  })
})

describe('calloutLanguage', () => {
  it('is the language other than French that most guests read', () => {
    expect(calloutLanguage(aSiteStats().languages)).toBe('en')
  })

  it('is nothing while the guests are not counted, or when only French is read', () => {
    const { languages } = aSiteStats()
    const onlyFrench = { fr: 9, en: 0, de: 0, es: 0, it: 0, nl: 0, pt: 0 }

    expect(calloutLanguage({ ...languages, guests: null })).toBeNull()
    expect(calloutLanguage({ ...languages, guests: onlyFrench })).toBeNull()
  })
})

describe('capitalized', () => {
  it('puts the first letter in capitals and leaves an empty text alone', () => {
    expect(capitalized('français', 'fr')).toBe('Français')
    expect(capitalized('', 'fr')).toBe('')
  })
})

describe('heatSummary', () => {
  it('names the busiest weekday and hour, and the media of a week on average', () => {
    const grid = heatGrid(aSiteStats().heatmap)

    const summary = heatSummary(grid)

    expect(summary).toMatchObject({ row: 5, hour: 22, peak: 12.5 })
    expect(summary?.perWeek).toBeCloseTo(12.5 + 7 * 6 * 1.2 - 1.2, 5)
  })

  it('is nothing when no media came', () => {
    expect(heatSummary(heatGrid([]))).toBeNull()
  })
})
