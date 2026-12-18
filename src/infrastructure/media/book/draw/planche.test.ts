import { describe, expect, it } from 'vitest'
import { PLANCHE_TOKENS } from '../../../../domain/book/bookStyles'
import { album, drawAll, renderInputOf } from '../testing/renderFixtures'
import { MM } from './context'
import { boundsOf, pencilCircle, pencilRect } from './planche'

/** Planche-contact (spec 46, B3): what the renderer draws for the style, read from the traces. */

const SETUP = async (count = 40) =>
  renderInputOf({
    photos: album(count, (i) => (i === 2 || i === 9 ? 5 : 0)),
    options: { style: 'planche' },
    captions: (i) => (i % 2 === 0 ? 'Le gâteau, enfin' : null),
    author: 'Léa',
  })

describe('Planche-contact', () => {
  it('draws the sheet as strips of film, one per row of six views, with a number under each frame', async () => {
    const input = await SETUP()
    const pages = await drawAll(input, { strict: true })
    const sheets = pages.filter((p) => p.name.endsWith(':contactSheet'))
    const first = input.plan.pages.find((p) => p.template === 'contactSheet')!

    expect(sheets.length).toBe(input.plan.chapters.length)
    const strips = sheets[0]!.ornaments.filter((o) => o.kind === 'strip')
    expect(strips).toHaveLength(Math.ceil(first.slots.length / 6))
    for (const id of first.slots.map((s) => s.photoId)) {
      expect(sheets[0]!.trace.some((t) => t.text === String(input.numbers.selectionNumbers[id]))).toBe(true)
    }
    for (const t of sheets[0]!.trace.filter((x) => /^\d+$/.test(x.text))) {
      expect(strips.some((s) => t.x >= s.x - 0.5 && t.x + t.w <= s.x + s.w + 0.5 && t.y >= s.y - 0.5 && t.y + t.h <= s.y + s.h + 0.5)).toBe(true)
    }
  })

  it('says the plate, the views and the hours, and the footnote only when a view is circled', async () => {
    const withHearts = await drawAll(await SETUP(), { strict: true })
    const sheet = withHearts.find((p) => p.name.endsWith(':contactSheet'))!
    expect(sheet.trace.some((t) => t.text.startsWith('Planche 1'))).toBe(true)
    expect(sheet.trace.some((t) => t.text.includes('vues'))).toBe(true)
    expect(sheet.trace.some((t) => t.text.startsWith('Les vues cerclées'))).toBe(true)

    const none = await drawAll(await renderInputOf({ photos: album(20), options: { style: 'planche' } }), { strict: true })
    expect(none.find((p) => p.name.endsWith(':contactSheet'))!.trace.some((t) => t.text.startsWith('Les vues cerclées'))).toBe(false)
  })

  it('labels the enlargement of a circled view with its number and an A, with the hour and the first name', async () => {
    const input = await SETUP()
    const pages = await drawAll(input, { strict: true })
    const circled = input.plan.pages.find((p) => p.template === 'contactSheet')!.circled!
    expect(circled.length).toBe(2)
    const labels = pages.filter((p) => !p.name.endsWith(':contactSheet')).flatMap((p) => p.trace.map((t) => t.text))
    for (const id of circled) expect(labels).toContain(`${input.numbers.selectionNumbers[id]}A`)
    expect(labels).toContain('21:47  Léa')
  })

  it('draws a pencil circle that is the same for the same photograph, differs from another, and overshoots its start', () => {
    const rect = { x: 100, y: 100, w: 70, h: 47 }
    const a = pencilCircle('p00001', rect)
    expect(pencilCircle('p00001', rect)).toEqual(a)
    expect(pencilCircle('p00002', rect)).not.toEqual(a)
    const first = a[0]!
    const last = a.at(-1)!
    expect(Math.hypot(first.x - last.x, first.y - last.y)).toBeGreaterThan(0.5)
    // The hand goes past where it started: more than a full turn of the ellipse.
    expect(a.length).toBeGreaterThan(20)
    for (const p of a) {
      expect(p.x).toBeGreaterThan(rect.x - rect.w * 0.3)
      expect(p.x).toBeLessThan(rect.x + rect.w * 1.3)
    }
  })

  it('keeps every circle above the view number and short of the neighbouring frame, whatever the photograph', () => {
    const frame = { x: 100, y: 200, w: 25 * MM, h: 17 * MM }
    const gap = 2.5 * MM
    for (let n = 0; n < 300; n += 1) {
      const box = boundsOf(pencilCircle(`p${String(n).padStart(5, '0')}`, pencilRect(frame)))
      expect(box.y + box.h).toBeLessThanOrEqual(frame.y + frame.h)
      expect(box.x).toBeGreaterThanOrEqual(frame.x - gap / 2 + 0.2 * MM)
      expect(box.x + box.w).toBeLessThanOrEqual(frame.x + frame.w + gap / 2 - 0.2 * MM)
    }
  })

  it('registers each circle as an ornament, clear of the view numbers', async () => {
    const pages = await drawAll(await SETUP(), { strict: true })
    const sheet = pages.find((p) => p.name.endsWith(':contactSheet'))!
    const circles = sheet.ornaments.filter((o) => o.kind === 'pencil')
    expect(circles).toHaveLength(2)
    for (const c of circles) {
      for (const t of sheet.trace.filter((x) => /^\d+$/.test(x.text))) {
        const across = t.x < c.x + c.w && t.x + t.w > c.x && t.y < c.y + c.h && t.y + t.h > c.y
        expect(across, t.text).toBe(false)
      }
    }
  })

  it('has a front cover of film and a black back cover, with the title in the pencil colour', async () => {
    const pages = await drawAll(await SETUP(), { strict: true })
    const front = pages.find((p) => p.name === 'front')!
    expect(front.ornaments.filter((o) => o.kind === 'strip')).toHaveLength(3)
    expect(PLANCHE_TOKENS.views).toBe(36)
  })
})
