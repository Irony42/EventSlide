import { describe, expect, it } from 'vitest'
import { folioEntriesOf, hasFolio } from '../../../domain/book/bookFolio'
import { contentsEntries } from '../../../domain/book/bookContents'
import { BOOK_STYLES } from '../../../domain/book/bookOptionsV2'
import { planForPrint } from '../../../domain/book/bookPrint'
import { BOOK_EDIT_LIMITS } from '../../../domain/book/bookDraft'
import { BOOK_STYLE_DEFS } from '../../../domain/book/bookStyles'
import { makeMessage } from '../../../domain/book/testing/bookFixtures'
import { TRIM_PT, type OrnamentTrace } from './draw/context'
import { album, drawAll, renderInputOf, type DrawnPage } from './testing/renderFixtures'

const LONG = 'Standesamtliche Trauung und Sektempfang im Schlossgarten an der Elbe'.slice(
  0,
  BOOK_EDIT_LIMITS.chapterTitle,
)

const overlap = (
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
): boolean =>
  Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.5 &&
  Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.5

/** The texts of the folio line of a drawn page: everything set in its band. */
const footOf = (page: DrawnPage) =>
  page.trace.filter((t) => t.y >= 0.918 * TRIM_PT && t.y + t.h < 0.96 * TRIM_PT)

describe.each(BOOK_STYLES)('%s: the number at the foot of a page (spec 53, P6)', { timeout: 60_000 }, (style) => {
  const bookOf = async (hourFooter: boolean) =>
    renderInputOf({
      photos: album(30, (i) => (i < 6 ? 4 : 0)),
      messages: [1, 2, 3, 4, 5, 6].map((n) => makeMessage({ n, length: n === 1 ? 500 : 90 })),
      options: { style, includeGuestbook: true, timeline: true, hourFooter },
      captions: (i) => (i % 2 === 0 ? 'Une légende assez longue sur la photo' : null),
      missions: (i) => (i % 3 === 0 ? 'Le selfie le plus drôle' : null),
    })

  it('prints the plan number and the name of the part at the outer edge, and crosses nothing', async () => {
    {
      const hourFooter = true
      const input = await bookOf(hourFooter)
      const entries = folioEntriesOf(input.plan, 'fr')
      const pages = await drawAll(input, { strict: true, only: () => true })
      const def = BOOK_STYLE_DEFS[style]
      let at = 0
      let hours = 0
      for (const [i, planned] of input.plan.pages.entries()) {
        const faces = planned.template === 'wide' ? 2 : 1
        for (const drawn of pages.slice(at, at + faces)) {
          const number = String(entries[i]!.number)
          const foot = footOf(drawn).filter((t) => t.text === number)
          if (!hasFolio(planned.template, def)) {
            expect(foot, drawn.name).toHaveLength(0)
            continue
          }
          expect(foot, `${drawn.name} ${number}`).toHaveLength(1)
          const centre = foot[0]!.x + foot[0]!.w / 2
          expect(centre > TRIM_PT / 2, drawn.name).toBe(entries[i]!.number % 2 === 1)
          const line = footOf(drawn)
          // The hour (21:47 in these fixtures) stands on the binding side, away from the number.
          for (const hour of line.filter((t) => /21\D{1,3}47/.test(t.text))) {
            hours += 1
            const middle = hour.x + hour.w / 2
            expect(middle < TRIM_PT / 2, `${drawn.name} ${hour.text}`).toBe(entries[i]!.number % 2 === 1)
          }
          for (const text of line) {
            for (const other of drawn.trace) {
              if (other !== text) expect(overlap(text, other), `${drawn.name}: ${text.text} / ${other.text}`).toBe(false)
            }
            const crossed = drawn.ornaments.filter(
              (o: OrnamentTrace) =>
                overlap(text, o) && !(o.x <= 0 && o.w >= TRIM_PT) && o.kind !== 'paper',
            )
            expect(crossed.map((o) => o.kind), `${drawn.name}: ${text.text}`).toEqual([])
          }
        }
        at += faces
      }
      expect(hours).toBeGreaterThan(0)
    }
  })

  it.each(['postcards', 'letters', 'columns', 'cards', 'pencil', 'back'] as const)(
    'keeps the foot clear of the guest book drawn as %s',
    async (guestbook) => {
      const input = await renderInputOf({
        photos: album(6),
        messages: [1, 2, 3, 4, 5, 6].map((n) => makeMessage({ n, length: n === 1 ? 500 : 90 })),
        options: { style, includeGuestbook: true, guestbook, hourFooter: true },
        // A name that takes two lines on a postcard, under its stamp.
        author: 'Jean-Baptiste de La Rochefoucauld',
      })
      const pages = await drawAll(input, { only: (p) => p.template === 'messages' })
      expect(pages.length).toBeGreaterThan(0)
      for (const drawn of pages) {
        const stamps = drawn.ornaments.filter((o) => o.kind === 'stamp' || o.kind === 'postmark')
        for (const text of drawn.trace) {
          expect(
            stamps.filter((o) => overlap(text, o)),
            `${drawn.name}: ${text.text}`,
          ).toEqual([])
        }
        const line = footOf(drawn).filter((t) => t.text === input.texts.guestbook)
        expect(line, drawn.name).toHaveLength(1)
        for (const text of line) {
          const crossed = drawn.ornaments.filter((o) => o.kind !== 'paper' && overlap(text, o))
          expect(crossed.map((o) => o.kind), drawn.name).toEqual([])
        }
      }
    },
  )

  it('writes a long chapter name whole on one line, beside the hour', async () => {
    const input = await bookOf(true)
    const host = {
      thanksTitle: null,
      back: null,
      endNote: null,
      dedication: null,
      textPages: {},
      focal: {},
      chapters: Object.fromEntries(input.plan.chapters.map((c) => [c.index, { title: LONG }])),
    }
    const pages = await drawAll({ ...input, host }, { only: (p) => p.template !== 'chapter' })
    const names = pages.flatMap((page) => footOf(page).filter((t) => t.text === LONG))
    expect(input.plan.chapters.length).toBeGreaterThan(0)
    expect(names.length).toBeGreaterThan(0)
    expect(names.every((t) => !t.overflowed)).toBe(true)
  })

  it('numbers every page the contents page cites, printer version included', async () => {
    const input = await bookOf(false)
    const sizes = new Map(album(30).map((p) => [p.id, p]))
    const printed = planForPrint(input.plan.pages, style, sizes)
    if (printed.kind !== 'ready') throw new Error('no printer version')
    const screen = folioEntriesOf(input.plan, 'fr')
    const print = folioEntriesOf({ ...input.plan, pages: printed.pages }, 'fr')
    for (const line of contentsEntries(input.plan, 'fr')) {
      const onScreen = screen.findIndex((e) => e.number === line.page)
      expect(onScreen, line.label).toBeGreaterThanOrEqual(0)
      // The same face of the printer version carries the same number, and the same part of the book.
      const onPaper = print.findIndex((e) => e.number === line.page)
      expect(onPaper, line.label).toBeGreaterThanOrEqual(0)
      expect(print[onPaper]!.title, line.label).toBe(screen[onScreen]!.title)
    }
  })
})
