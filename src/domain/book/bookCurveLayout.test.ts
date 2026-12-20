import { describe, expect, it } from 'vitest'
import { EVENT_LANGUAGES } from '../events/eventLanguage'
import { QUARTER_MS, curveViewOf, type CurveView } from './bookCurve'
import {
  HOUR_FOOT_BOX,
  curveLayout,
  curvePalette,
  firstSlotOf,
  hourFootOf,
  type CurveShape,
} from './bookCurveLayout'
import { BOOK_STYLES } from './bookOptionsV2'
import { BOOK_STYLE_DEFS, resolveBookColours } from './bookStyles'

const T = Date.UTC(2026, 5, 6, 17, 0)
const viewOf = (bars: number[], language: (typeof EVENT_LANGUAGES)[number] = 'fr'): CurveView =>
  curveViewOf({ histogram: bars, histogramStart: T }, 'Europe/Paris', language)!

const BELL = [1, 3, 4, 9, 14, 20, 18, 11, 6, 4, 2, 0, 0, 1]

const boundsOf = (shape: CurveShape): { x0: number; y0: number; x1: number; y1: number } => {
  switch (shape.k) {
    case 'rect':
    case 'text':
      return { x0: shape.x, y0: shape.y, x1: shape.x + shape.w, y1: shape.y + shape.h }
    case 'line':
      return {
        x0: Math.min(shape.x1, shape.x2),
        y0: Math.min(shape.y1, shape.y2),
        x1: Math.max(shape.x1, shape.x2),
        y1: Math.max(shape.y1, shape.y2),
      }
    case 'poly':
      return {
        x0: Math.min(...shape.points.map((p) => p[0])),
        y0: Math.min(...shape.points.map((p) => p[1])),
        x1: Math.max(...shape.points.map((p) => p[0])),
        y1: Math.max(...shape.points.map((p) => p[1])),
      }
    case 'ellipse':
      return {
        x0: shape.cx - shape.rx,
        y0: shape.cy - shape.ry,
        x1: shape.cx + shape.rx,
        y1: shape.cy + shape.ry,
      }
  }
}

describe.each(BOOK_STYLES)('%s: the layout of the curve', (style) => {
  const def = BOOK_STYLE_DEFS[style]

  it('is the same on every run', () => {
    expect(curveLayout(viewOf(BELL), def)).toEqual(curveLayout(viewOf(BELL), def))
  })

  it.each([
    [BELL],
    [[7]],
    [new Array(30).fill(2)],
    [new Array(96 * 3 + 5).fill(1).map((_, i) => (i % 9) + 1)],
  ])('keeps every shape on the page and every text above the style’s floor (%#)', (bars) => {
    const shapes = curveLayout(viewOf(bars), def)
    for (const shape of shapes) {
      const b = boundsOf(shape)
      expect(b.x0, JSON.stringify(shape).slice(0, 80)).toBeGreaterThanOrEqual(0)
      expect(b.y0).toBeGreaterThanOrEqual(0)
      expect(b.x1).toBeLessThanOrEqual(100.0001)
      expect(b.y1).toBeLessThanOrEqual(100.0001)
      if (shape.k === 'text') {
        expect(shape.min).toBeGreaterThanOrEqual(def.minBodySize)
        expect(shape.size).toBeGreaterThanOrEqual(shape.min)
      }
    }
  })

  it('draws a bar for every non-empty quarter and none for an empty one', () => {
    const shapes = curveLayout(viewOf(BELL), def)
    const bars = shapes.filter((s) => s.k === 'rect' || s.k === 'poly').length
    expect(bars).toBeGreaterThan(0)
    // the empty stretch (two quarters at 0) has nothing standing in it: no filled shape starts there
    const slot = 80 / BELL.length
    const gapX0 = 10 + 11 * slot
    const gapX1 = 10 + 13 * slot
    const standing = shapes.filter(
      (s) =>
        s.k === 'rect' &&
        s.fill !== null &&
        s.h > 0.3 &&
        s.w < slot * 1.2 &&
        s.y > 60 &&
        s.x > gapX0 + slot * 0.6 &&
        s.x + s.w < gapX1 - slot * 0.6,
    )
    expect(standing).toEqual([])
  })

  it('keeps an empty quarter on the axis, in the line of La Gazette too', () => {
    const shapes = curveLayout(viewOf([3, 0, 3]), BOOK_STYLE_DEFS.gazette)
    const line = shapes.find((s) => s.k === 'poly' && s.stroke === 'ink')
    const base = 31 + 50 * (1 - 0.12)
    expect(line?.k === 'poly' && line.points.map((p) => p[1] === base)).toEqual([
      false,
      false,
      true,
      true,
      false,
      false,
    ])
  })

  it('words the page with the view, in the style’s sizes', () => {
    const view = viewOf(BELL)
    const texts = curveLayout(view, def).filter((s) => s.k === 'text')
    const said = texts.map((s) => (s.k === 'text' ? s.text : ''))
    for (const wanted of [
      view.title,
      view.subtitle,
      view.caption,
      view.peakCount,
      view.peakTime,
      ...view.ticks.map((t) => t.label),
    ]) {
      expect(said).toContain(wanted)
    }
  })

  it('has one palette colour for every ink a shape names', () => {
    const palette = curvePalette(def, resolveBookColours(style, 345))
    for (const shape of curveLayout(viewOf(BELL), def)) {
      for (const ink of [
        (shape as { fill?: string | null }).fill,
        (shape as { stroke?: string | null }).stroke,
        (shape as { color?: string }).color,
      ]) {
        if (ink !== undefined && ink !== null) expect(palette).toHaveProperty(ink)
      }
    }
    for (const colour of Object.values(palette)) expect(colour).toMatch(/^#[0-9a-f]{6}$/i)
  })
})

describe('the peak annotation', () => {
  it('stays inside the chart whichever end the peak is at, in every language', () => {
    for (const language of EVENT_LANGUAGES) {
      for (const bars of [
        [9, 1, 1, 1, 1, 1, 1, 1],
        [1, 1, 1, 1, 1, 1, 1, 9],
      ]) {
        const view = viewOf(bars, language)
        const count = curveLayout(view, BOOK_STYLE_DEFS.classique).find(
          (s) => s.k === 'text' && s.text === view.peakCount,
        )!
        const b = boundsOf(count)
        expect(b.x0).toBeGreaterThanOrEqual(10)
        expect(b.x1).toBeLessThanOrEqual(90.0001)
      }
    }
  })

  it('sits over the highest bar, which is annotated by its first quarter when two are level', () => {
    const view = viewOf([2, 9, 9, 3])
    expect(view.peak).toBe(1)
    const shapes = curveLayout(view, BOOK_STYLE_DEFS.classique)
    const leader = shapes.find((s) => s.k === 'line' && s.sw === 0.5)!
    // the second bar of four, in the middle of its slot
    expect(leader.k === 'line' && leader.x1).toBeCloseTo(10 + 80 * (1.5 / 4), 5)
  })
})

describe('the hour in the foot', () => {
  const colours = resolveBookColours('classique', 345)
  const page = (template: string, count = 2) => ({
    template,
    slots: Array.from({ length: count }, () => ({})),
  })

  it('is the page’s hour in the style’s own place, colour and size', () => {
    const left = hourFootOf(
      page('grid4'),
      BOOK_STYLE_DEFS.magazine,
      resolveBookColours('magazine', 345),
      '21:47',
    )!
    expect(left).toMatchObject({ text: '21:47', align: 'left', kicker: true, box: HOUR_FOOT_BOX })
    expect(hourFootOf(page('grid4'), BOOK_STYLE_DEFS.gazette, colours, '21:47')!.align).toBe(
      'right',
    )
    expect(hourFootOf(page('grid4'), BOOK_STYLE_DEFS.classique, colours, '21:47')!.align).toBe(
      'center',
    )
    expect(hourFootOf(page('grid4'), BOOK_STYLE_DEFS.souvenir, colours, '21:47')!.size).toBe(11)
  })

  it.each(['wide', 'chapter', 'favourites', 'missionOpen', 'missionSheet'])(
    'is not on a %s page',
    (template) => {
      expect(hourFootOf(page(template), BOOK_STYLE_DEFS.classique, colours, '21:47')).toBeNull()
    },
  )

  it('is not on a page that runs its photograph to the edge', () => {
    expect(hourFootOf(page('full', 1), BOOK_STYLE_DEFS.magazine, colours, '21:47')).toBeNull()
    expect(hourFootOf(page('full', 1), BOOK_STYLE_DEFS.classique, colours, '21:47')).not.toBeNull()
  })

  it('is not on a page without a photograph, nor when the hour is unknown', () => {
    expect(hourFootOf(page('messages', 0), BOOK_STYLE_DEFS.classique, colours, '21:47')).toBeNull()
    expect(hourFootOf(page('grid4'), BOOK_STYLE_DEFS.classique, colours, undefined)).toBeNull()
    expect(hourFootOf(page('grid4'), BOOK_STYLE_DEFS.classique, colours, '')).toBeNull()
  })

  it('names the first photograph to have arrived on the page', () => {
    const slots = [{ photoId: 'a' }, { photoId: 'b' }, { photoId: 'c' }]
    expect(firstSlotOf(slots, { a: 9, b: 4, c: 7 })).toBe(1)
    expect(firstSlotOf(slots, { a: 3, b: 3, c: 7 })).toBe(0)
    expect(firstSlotOf(slots, {})).toBe(0)
    expect(firstSlotOf(slots, { b: 4 })).toBe(1)
    expect(firstSlotOf(slots, { a: 5, c: 2 })).toBe(2)
  })
})

describe('the quarter', () => {
  it('is fifteen minutes', () => {
    expect(QUARTER_MS).toBe(900_000)
  })
})
