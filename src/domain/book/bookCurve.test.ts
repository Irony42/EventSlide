import { describe, expect, it } from 'vitest'
import { EVENT_LANGUAGES } from '../events/eventLanguage'
import {
  CURVE_OFFERED_FROM,
  HOURLY_ABOVE,
  MAX_QUARTERS,
  QUARTER_MS,
  curveViewOf,
  histogramOf,
} from './bookCurve'
import { CURVE_TEXTS } from './bookCurveTexts'
import { composeBook } from './bookPlan'
import type { BookInput } from './bookInput'
import { COUNTS, OPTIONS, makePhoto } from './testing/bookFixtures'

/** 2026-06-06 19:00 in Paris (17:00 UTC), on a quarter. */
const T = Date.UTC(2026, 5, 6, 17, 0)
const at = (quarter: number, extra = 0): number => T + quarter * QUARTER_MS + extra * 60_000

const inputOf = (times: number[]): BookInput => ({
  photos: times.map((time) => makePhoto({ minute: 0, createdAt: new Date(time) })),
  messages: [],
  counts: { ...COUNTS, photos: times.length },
})

describe('histogramOf', () => {
  it('makes none from a time that is not one', () => {
    expect(histogramOf([T, Number.NaN])).toBeNull()
  })

  it('counts the photographs per quarter of an hour, from the quarter of the first one', () => {
    const made = histogramOf([at(0, 1), at(0, 14), at(1), at(3, 5), at(3, 6), at(3, 7)])!
    expect(made.start).toBe(T)
    expect(made.histogram).toEqual([2, 1, 0, 3])
  })

  it('leaves an empty stretch at 0 and never smooths', () => {
    const made = histogramOf([at(0), at(10)])!
    expect(made.histogram).toEqual([1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1])
  })

  it('sums to the number of photographs, whatever their order', () => {
    const times = [at(5, 3), at(0), at(2, 9), at(5, 10), at(1)]
    expect(histogramOf(times)!.histogram.reduce((a, b) => a + b, 0)).toBe(times.length)
    expect(histogramOf([...times].reverse())).toEqual(histogramOf(times))
  })

  it('makes none for no photograph, or for an album over more than twenty days', () => {
    expect(histogramOf([])).toBeNull()
    expect(histogramOf([T, T + (MAX_QUARTERS - 1) * QUARTER_MS])!.histogram).toHaveLength(
      MAX_QUARTERS,
    )
    expect(histogramOf([T, T + MAX_QUARTERS * QUARTER_MS])).toBeNull()
  })
})

describe('the plan of a book with the curve', () => {
  const times = [at(0), at(1), at(1, 2), at(4)]

  it('has a timeline page and the histogram only when the host asked', () => {
    const off = composeBook(inputOf(times), OPTIONS)
    expect(off.pages.some((page) => page.template === 'timeline')).toBe(false)
    expect(off.histogram).toBeUndefined()
    expect(off.histogramStart).toBeUndefined()
    expect(composeBook(inputOf(times), { ...OPTIONS, timeline: false }).histogram).toBeUndefined()

    const on = composeBook(inputOf(times), { ...OPTIONS, timeline: true })
    expect(on.pages.filter((page) => page.template === 'timeline')).toHaveLength(1)
    expect(on.histogram).toEqual([1, 2, 0, 0, 1])
    expect(on.histogramStart).toBe(T)
  })

  it('puts the page before the thanks, with an even total', () => {
    const on = composeBook(inputOf(times), { ...OPTIONS, timeline: true })
    const templates = on.pages.map((page) => page.template)
    expect(templates.indexOf('timeline')).toBeLessThan(templates.indexOf('thanks'))
    expect(on.pages.reduce((n) => n + 1, 0) % 2).toBe(0)
  })

  it('sits after the guest book and before the end, inside the endpapers, with endpapers on', () => {
    const on = composeBook(inputOf(times), { ...OPTIONS, timeline: true, endpapers: 'colour' })
    const templates = on.pages.map((page) => page.template)
    const at1 = templates.indexOf('timeline')
    expect(templates.filter((t) => t === 'timeline')).toHaveLength(1)
    expect(templates.slice(0, 2)).toEqual(['endpaper', 'endpaper'])
    expect(templates.slice(-2)).toEqual(['endpaper', 'endpaper'])
    expect(at1).toBeGreaterThan(templates.indexOf('stats'))
    expect(at1).toBeLessThan(templates.length - 2)
    expect(
      templates.slice(at1 + 1).every((t) => ['blank', 'thanks', 'end', 'endpaper'].includes(t)),
    ).toBe(true)
    expect(on.pages.length % 2).toBe(0)
  })

  it('counts every published photograph, even one the selection leaves out (the sum is counts.photos)', () => {
    const many = Array.from({ length: 80 }, (_, i) => at(i % 12, i))
    const on = composeBook(inputOf(many), {
      ...OPTIONS,
      timeline: true,
      selection: { kind: 'best', target: 60 },
    })
    expect(on.histogram!.reduce((a, b) => a + b, 0)).toBe(80)
  })

  it('makes no page for an album spread over more than twenty days', () => {
    const on = composeBook(inputOf([T, T + MAX_QUARTERS * QUARTER_MS]), {
      ...OPTIONS,
      timeline: true,
    })
    expect(on.pages.some((page) => page.template === 'timeline')).toBe(false)
    expect(on.histogram).toBeUndefined()
  })
})

describe('curveViewOf', () => {
  const plan = (histogram: number[], start = T): Parameters<typeof curveViewOf>[0] => ({
    histogram,
    histogramStart: start,
  })

  it('has none without a histogram', () => {
    expect(curveViewOf({}, 'Europe/Paris', 'fr')).toBeNull()
    expect(curveViewOf(plan([]), 'Europe/Paris', 'fr')).toBeNull()
    expect(curveViewOf({ histogram: [1] }, 'Europe/Paris', 'fr')).toBeNull()
  })

  it('names the peak (the first of equals) and the range in the book’s zone', () => {
    const view = curveViewOf(plan([1, 5, 9, 9, 2]), 'Europe/Paris', 'fr')!
    expect(view.unit).toBe(15)
    expect(view.peak).toBe(2)
    expect(view.max).toBe(9)
    // 17:00 UTC is 19 h in Paris; the third bar starts at 19 h 30
    expect(view.peakTime).toBe('19\u00a0h\u00a030')
    expect(view.subtitle).toBe(
      'Photos reçues par quart d’heure, de 19\u00a0h\u00a000 à 20\u00a0h\u00a015',
    )
    expect(view.caption).toBe(
      'Le pic\u00a0: 19\u00a0h\u00a030, 9\u00a0photos en un quart d’heure. Au total, 26\u00a0photos.',
    )
  })

  it.each(EVENT_LANGUAGES)('words the screen reader label in %s for both units', (language) => {
    const quarters = curveViewOf(plan([1, 2]), 'Europe/Paris', language)!
    const hours = curveViewOf(plan(new Array(HOURLY_ABOVE + 4).fill(1)), 'Europe/Paris', language)!
    expect(quarters.label).not.toBe(hours.label)
  })

  it('says per hour to a screen reader once the bars are hours', () => {
    const hourly = curveViewOf(plan(new Array(HOURLY_ABOVE + 4).fill(1)), 'Europe/Paris', 'en')!
    expect(hourly.label).toContain('per hour')
    expect(curveViewOf(plan([1, 2]), 'Europe/Paris', 'en')!.label).toContain('per quarter hour')
  })

  it('still names where an evening starts when it never crosses a whole hour', () => {
    const view = curveViewOf(plan([2, 3], T + 15 * 60_000), 'Europe/Paris', 'fr')!
    expect(view.ticks).toEqual([{ bar: 0, label: '19\u00a0h' }])
  })

  it('names the hour that comes twice when the clocks go back only once', () => {
    // 29 October 2028, 00:00 UTC is 2 h CEST; 01:00 UTC is 2 h CET again
    const view = curveViewOf(
      plan(new Array(16).fill(1), Date.UTC(2028, 9, 29, 0, 0)),
      'Europe/Paris',
      'fr',
    )!
    const labels = view.ticks.map((tick) => tick.label)
    expect(new Set(labels).size).toBe(labels.length)
  })

  it('labels the whole hours, and thins them out so that they stay apart', () => {
    const short = curveViewOf(plan(new Array(9).fill(1)), 'Europe/Paris', 'fr')!
    expect(short.ticks).toEqual([
      { bar: 0, label: '19\u00a0h' },
      { bar: 4, label: '20\u00a0h' },
      { bar: 8, label: '21\u00a0h' },
    ])
    const long = curveViewOf(plan(new Array(HOURLY_ABOVE).fill(1)), 'Europe/Paris', 'fr')!
    expect(long.ticks.length).toBeLessThanOrEqual(6)
    const gaps = long.ticks.map((tick, i) => tick.bar - (long.ticks[i - 1]?.bar ?? tick.bar))
    expect(new Set(gaps.slice(1)).size).toBe(1)
  })

  it('adds the bars up by the hour past three days, and keeps the total', () => {
    const quarters = new Array(HOURLY_ABOVE + 1).fill(0)
    quarters[0] = 2
    quarters[1] = 3
    quarters[3] = 4
    quarters[4] = 7
    const view = curveViewOf(plan(quarters, T + QUARTER_MS), 'Europe/Paris', 'fr')!
    expect(view.unit).toBe(60)
    // the first photograph is at 19 h 15: the quarters before the hour are counted in it
    expect(view.bars.slice(0, 2)).toEqual([5, 11])
    expect(view.bars.reduce((a, b) => a + b, 0)).toBe(16)
    expect(view.caption).toContain('en une heure')
  })

  it('reads the hours in the zone, half hours included', () => {
    const view = curveViewOf(plan([1, 1, 1, 1, 1]), 'Asia/Kolkata', 'en')!
    // 17:00 UTC is 10:30 PM in Kolkata
    expect(view.subtitle).toContain('10:30\u00a0PM')
    expect(view.ticks.map((tick) => tick.bar)).toEqual([2])
  })

  it.each(EVENT_LANGUAGES)(
    '%s: every word is there, and a single photograph reads in the singular',
    (language) => {
      const view = curveViewOf(plan([1]), 'Europe/Paris', language)!
      expect(view.title).toBe(CURVE_TEXTS[language].title)
      for (const text of [view.title, view.subtitle, view.caption, view.label, view.peakCount]) {
        expect(text.trim()).not.toBe('')
        expect(text).not.toContain('undefined')
      }
      expect(view.peakCount).toMatch(/^1\u00a0/)
    },
  )

  it('is offered from sixty photographs', () => {
    expect(CURVE_OFFERED_FROM).toBe(60)
  })
})
