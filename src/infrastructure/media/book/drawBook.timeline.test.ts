import { folioLine, folioSize } from '../../../domain/book/bookFolio'
import { describe, expect, it } from 'vitest'
import { EVENT_LANGUAGES } from '../../../domain/events/eventLanguage'
import { curveViewOf, } from '../../../domain/book/bookCurve'
import { BOOK_STYLES } from '../../../domain/book/bookOptionsV2'
import { HOUR_FOOT_BOX } from '../../../domain/book/bookCurveLayout'
import { BOOK_STYLE_DEFS } from '../../../domain/book/bookStyles'
import { makePhoto } from '../../../domain/book/testing/bookFixtures'
import { TRIM_PT, drawPage } from './drawBook'
import { drawAll, drawOne, renderInputOf } from './testing/renderFixtures'

/**
 * Spec 49, PR 5: the curve of the evening and the hour in the foot of a page, on the eight styles and in seven languages,
 * drawn **strict** (a text that does not fit its box throws): every label of the axis, the annotation of the peak and the
 * three lines of words stay inside their boxes and above the style's own floor.
 */

/** 19:00 in Paris. */
const T = Date.UTC(2026, 5, 6, 17, 0)

/** An evening: `count` photographs, a bell of arrival times around the third hour, over `days` days when asked. */
const evening = (count: number, days = 1) =>
  Array.from({ length: count }, (_, i) => {
    const slot = Math.floor((i * days) / count)
    const within = Math.round(150 + 90 * Math.sin(i * 1.7) * Math.cos(i * 0.31))
    return makePhoto({ minute: 0, createdAt: new Date(T + slot * 86_400_000 + within * 60_000), width: 1600, height: 1200 })
  })

const timelineOf = (input: Awaited<ReturnType<typeof renderInputOf>>) =>
  input.plan.pages.find((page) => page.template === 'timeline')!

describe.each(BOOK_STYLES)('%s: the curve page', (style) => {
  const floor = BOOK_STYLE_DEFS[style].minBodySize

  it.each(EVENT_LANGUAGES)('draws %s whole, above the floor, inside the page', async (language) => {
    const input = await renderInputOf({
      photos: evening(96),
      options: { style, language, timeline: true, includeGuestbook: false },
    })
    const page = timelineOf(input)
    const drawn = await drawOne(input, 'timeline', (ctx) => drawPage(ctx, page, { firstMessages: false }), {
      strict: true,
      page,
    })
    const view = curveViewOf(input.plan, input.timeZone, language)!
    const said = drawn.trace.map((t) => t.text)
    for (const text of [view.title, view.subtitle, view.caption, view.peakCount, view.peakTime]) {
      expect(said, text).toContain(text)
    }
    for (const tick of view.ticks) expect(said).toContain(tick.label)
    for (const t of drawn.trace) {
      expect(t.overflowed, t.text).toBe(false)
      expect(t.h, t.text).toBeLessThanOrEqual(t.boxH + 0.5)
      expect(t.size, t.text).toBeGreaterThanOrEqual(floor)
      expect(t.x, t.text).toBeGreaterThanOrEqual(-0.5)
      expect(t.x + t.w, t.text).toBeLessThanOrEqual(TRIM_PT + 0.5)
      expect(t.y + t.boxH, t.text).toBeLessThanOrEqual(TRIM_PT + 0.5)
    }
  })

  it('draws a three-day evening by the hour, whole', async () => {
    const input = await renderInputOf({
      photos: evening(120, 4),
      options: { style, timeline: true, includeGuestbook: false },
    })
    const page = timelineOf(input)
    expect(input.plan.histogram!.length).toBeGreaterThan(96 * 3)
    const drawn = await drawOne(input, 'timeline', (ctx) => drawPage(ctx, page, { firstMessages: false }), {
      strict: true,
      page,
    })
    expect(drawn.trace.every((t) => !t.overflowed)).toBe(true)
    expect(drawn.trace.map((t) => t.text).join(' ')).toContain('en une heure')
  })

  it('keeps the ticks of the axis apart', async () => {
    const input = await renderInputOf({
      photos: evening(96),
      options: { style, timeline: true, includeGuestbook: false, language: 'de' },
    })
    const page = timelineOf(input)
    const drawn = await drawOne(input, 'timeline', (ctx) => drawPage(ctx, page, { firstMessages: false }), { strict: true, page })
    const ticks = curveViewOf(input.plan, input.timeZone, 'de')!.ticks.map((tick) => tick.label)
    const boxes = drawn.trace.filter((t) => ticks.includes(t.text)).sort((a, b) => a.x - b.x)
    expect(boxes.length).toBe(ticks.length)
    boxes.forEach((box, i) => {
      if (i > 0) expect(box.x).toBeGreaterThanOrEqual(boxes[i - 1]!.x + boxes[i - 1]!.w - 0.5)
    })
  })
})

describe('a book without the option', () => {
  it('has no timeline page and draws no hour', async () => {
    const input = await renderInputOf({ photos: evening(30), options: { includeGuestbook: false } })
    expect(input.plan.pages.some((page) => page.template === 'timeline')).toBe(false)
    const pages = await drawAll(input, { strict: true })
    expect(pages.flatMap((p) => p.trace).some((t) => t.text === '21:47')).toBe(false)
  })
})

describe.each(BOOK_STYLES)('%s: the hour in the foot', (style) => {
  it('is printed once on a page of photographs that carries it, below everything else, and nowhere else', async () => {
    const input = await renderInputOf({
      photos: evening(30),
      options: { style, hourFooter: true, includeGuestbook: false },
    })
    const pages = await drawAll(input, { strict: true })
    // Spec 53, P6: on a numbered page the hour is on the folio's line, else where it always was.
    const folioBox = folioLine(folioSize(BOOK_STYLE_DEFS[style]))
    const boxes = [folioBox, HOUR_FOOT_BOX]
    let seen = 0
    for (const drawn of pages) {
      const foot = drawn.trace.filter((t) => t.text === '21:47')
      if (foot.length === 0) continue
      seen += 1
      expect(foot).toHaveLength(1)
      expect(foot[0]!.size).toBeGreaterThanOrEqual(BOOK_STYLE_DEFS[style].minBodySize)
      const box = boxes.find(
        (b) => foot[0]!.y >= (b.y / 100) * TRIM_PT - 0.5 && foot[0]!.y + foot[0]!.h <= ((b.y + b.h) / 100) * TRIM_PT + 0.5,
      )
      expect(box, drawn.name).toBeDefined()
      const footY = (box!.y / 100) * TRIM_PT
      // nothing else of the page runs down into it
      for (const other of drawn.trace) {
        // The number and the name of the page share the line.
        if (other === foot[0] || (box === folioBox && other.y >= footY - 0.5)) continue
        expect(other.y + other.h, `${drawn.name}: ${other.text}`).toBeLessThanOrEqual(foot[0]!.y + 0.5)
      }
      expect(drawn.name).not.toMatch(/:(wide|chapter|favourites|timeline|messages|title)/)
    }
    expect(seen).toBeGreaterThan(0)
  })
})
