import { describe, expect, it } from 'vitest'
import { contentsEntries } from './bookContents'
import {
  FOLIO_CLEAR_Y,
  folioEntriesOf,
  folioLine,
  folioOf,
  folioSize,
  folioSideOf,
  hasFolio,
  hourBesideFolio,
  printFoliosOf,
} from './bookFolio'
import { hourFootOf } from './bookCurveLayout'
import { GUESTBOOK_OBJECTS, guestbookLayoutOf } from './bookGuestbook'
import { slotForStyle } from './bookSlots'
import { BOOK_STYLES, type BookStyle } from './bookOptionsV2'
import { composeBook } from './bookPlan'
import { planForPrint } from './bookPrint'
import { PRINT_PRESETS } from './bookPrintPresets'
import { BOOK_STYLE_DEFS, resolveBookColours } from './bookStyles'
import { BOOK_TEMPLATES, TEMPLATE_IDS, type TemplateId } from './bookTemplates'
import { COUNTS, OPTIONS, guest, makeMessage, makePhoto } from './testing/bookFixtures'

const colours = resolveBookColours('classique', 345)
const classique = BOOK_STYLE_DEFS.classique

const bookOf = (style: BookStyle, count: number) => {
  // Three moments of the evening, landscape and portrait, so that a chapter opens on a double page where it can.
  const photos = Array.from({ length: count }, (_, i) =>
    makePhoto({
      minute: i + Math.floor((i * 3) / count) * 200,
      width: i % 3 === 1 ? 3000 : 4000,
      height: i % 3 === 1 ? 4000 : 2250,
      guestId: guest(i % 5),
      reactions: i < 6 ? 5 : 0,
    }),
  )
  const messages = [1, 2, 3].map((n) => makeMessage({ n, length: 90 }))
  const plan = composeBook(
    { photos, messages, counts: { ...COUNTS, messages: 3 } },
    { ...OPTIONS, style, includeGuestbook: true, timeline: true },
  )
  return { plan, sizes: new Map(photos.map((p) => [p.id, p])) }
}

const page = (template: TemplateId) => ({ template, slots: [{}] })

describe('the pages that carry no number (spec 53, P6)', () => {
  it('leaves out the title, the chapter openings, double pages, endpapers, blanks and the last page', () => {
    const without = TEMPLATE_IDS.filter((template) => !hasFolio(template, classique))
    expect(without.sort()).toEqual(
      [
        'blank',
        'bleedPage',
        'bleedSpread',
        'chapter',
        'contactSheet',
        'end',
        'endpaper',
        'title',
        'wide',
      ].sort(),
    )
  })

  it('leaves out a photograph that bleeds to the edge, and only where the style bleeds it', () => {
    expect(hasFolio('full', BOOK_STYLE_DEFS.magazine)).toBe(false)
    expect(hasFolio('full', BOOK_STYLE_DEFS.riso)).toBe(false)
    expect(hasFolio('full', BOOK_STYLE_DEFS.souvenir)).toBe(true)
    expect(hasFolio('full', classique)).toBe(true)
  })
})

describe('the place of the foot', () => {
  const entry = (number: number) => ({ number, title: 'Dîner' })

  it('puts the number at the outer edge: right on an odd page, left on an even one', () => {
    const right = folioOf(page('grid4'), entry(19), classique, colours, false)!
    const left = folioOf(page('grid4'), entry(18), classique, colours, false)!
    expect([folioSideOf(19), folioSideOf(18)]).toEqual(['right', 'left'])
    expect(right.box.x + right.box.w).toBe(91)
    expect(left.box.x).toBe(9)
  })

  it('ends the line 10 mm from the foot, inside what a printer may not cut', () => {
    for (const style of BOOK_STYLES) {
      const { box } = folioOf(page('grid4'), entry(19), BOOK_STYLE_DEFS[style], colours, false)!
      expect(((100 - box.y - box.h) / 100) * 210).toBeGreaterThanOrEqual(10)
    }
  })

  it('leaves the binding side to the hour, on the same line', () => {
    for (const number of [18, 19]) {
      const folio = folioOf(page('grid4'), entry(number), classique, colours, true)!
      const hour = hourBesideFolio(folio.side, folio.size)
      expect([hour.box.y, hour.box.h]).toEqual([folio.box.y, folio.box.h])
      const inner = folio.side === 'right' ? hour.box.x + hour.box.w : folio.box.x + folio.box.w
      const outer = folio.side === 'right' ? folio.box.x : hour.box.x
      expect(inner).toBeLessThan(outer)
      expect(hour.align).toBe(folio.side === 'right' ? 'left' : 'right')
    }
  })

  it.each(BOOK_STYLES)('moves the hour of %s to the binding side of a numbered page', (style) => {
    const def = BOOK_STYLE_DEFS[style]
    const foot = (number: number) => hourFootOf(page('grid4'), def, colours, '21:47', number)!
    expect([foot(18).align, foot(19).align]).toEqual(['right', 'left'])
    expect(foot(18).box).toEqual(hourBesideFolio('left', foot(18).size).box)
  })

  it('keeps the hour of an unnumbered page where the style always set it', () => {
    expect(
      hourFootOf(page('contactSheet'), BOOK_STYLE_DEFS.planche, colours, '21:47', 4)!.box.y,
    ).toBe(95)
  })
})

describe('the name of the part of the book', () => {
  it('is the chapter from its first page on, then the favourites and the guest book, and nothing elsewhere', () => {
    const { plan } = bookOf('classique', 60)
    const entries = folioEntriesOf(plan, 'fr')
    const titles = contentsEntries(plan, 'fr').map((line) => line.label.replace(/^[IVX]+ · /, ''))
    plan.pages.forEach((planned, i) => {
      const { number, title } = entries[i]!
      if (!hasFolio(planned.template, classique)) return
      const chapter = [...plan.chapters].reverse().find((c) => c.firstPage <= number)
      if (planned.template === 'favourites') expect(title).toBe('Les coups de cœur')
      else if (planned.template === 'messages') expect(title).toBe('Le livre d’or')
      else if (['title', 'stats', 'timeline', 'thanks', 'end'].includes(planned.template))
        expect(title, planned.template).toBeNull()
      else if (planned.template !== 'contents' && chapter !== undefined)
        expect(title).toBe(titles[chapter.index])
    })
    expect(plan.chapters.length).toBeGreaterThan(1)
  })
})

describe('a book of one part (spec 53, P6)', () => {
  it('numbers its pages without footing them with the one chapter name', () => {
    const { plan } = bookOf('classique', 40)
    const first = plan.chapters[0]!
    const at = (chapters: typeof plan.chapters) =>
      folioEntriesOf({ ...plan, chapters }, 'fr').find((entry) => entry.number === first.firstPage)!
    expect(at(plan.chapters.slice(0, 2)).title).not.toBeNull()
    expect(at([first]).title).toBeNull()
  })
})

describe('the numbers against the contents page (spec 53, P6)', () => {
  it('numbers the second page a double page becomes on paper after the first', () => {
    const { plan, sizes } = bookOf('magazine', 60)
    expect(plan.pages.some((p) => p.template === 'wide')).toBe(true)
    const printed = planForPrint(plan.pages, 'magazine', sizes, PRINT_PRESETS.standard)
    if (printed.kind !== 'ready') throw new Error('no printer version')
    const paper = printFoliosOf(plan.pages, folioEntriesOf(plan, 'fr'), printed.pages)
    const numbers = paper.slice(
      0,
      printed.pages.findIndex((p) => p.template === 'thanks'),
    )
    expect(numbers.map((entry) => entry?.number)).toEqual(numbers.map((_, i) => i + 1))
  })

  it.each(BOOK_STYLES)(
    '%s: every page it cites has its number, in the printer version too',
    (style) => {
      // 24 pages of the small book are padded with blanks; the big one is not.
      for (const count of [14, 60]) {
        const { plan, sizes } = bookOf(style, count)
        for (const preset of [PRINT_PRESETS.standard, PRINT_PRESETS.layflat]) {
          const printed = planForPrint(plan.pages, style, sizes, preset)
          if (printed.kind !== 'ready') throw new Error('no printer version')
          const screen = folioEntriesOf(plan, 'fr')
          const paper = printFoliosOf(plan.pages, screen, printed.pages)
          expect(paper).toHaveLength(printed.pages.length)

          // Where each printer page sits in the book: a double page kept whole takes two faces.
          let face = 1
          const faces = printed.pages.map((p) => {
            const at = face
            face += BOOK_TEMPLATES[p.template].span
            return at
          })
          const thanks = printed.pages.findIndex((p) => p.template === 'thanks')
          paper.forEach((entry, i) => {
            if (i < thanks && entry !== undefined) expect(entry.number).toBe(faces[i])
          })
          expect(paper[thanks]!.number).toBe(
            screen[plan.pages.findIndex((p) => p.template === 'thanks')]!.number,
          )

          for (const line of contentsEntries(plan, 'fr')) {
            const at = faces.indexOf(line.page)
            expect(at, `${line.label} ${line.page}`).toBeGreaterThanOrEqual(0)
            expect(paper[at]!.number).toBe(line.page)
          }
        }
      }
    },
  )
})

describe('what a numbered page draws stays above its foot (spec 53, P6)', () => {
  it.each(BOOK_STYLES)('ends every photograph of %s above the line', (id) => {
    const style = BOOK_STYLE_DEFS[id]
    for (const template of TEMPLATE_IDS.filter((t) => hasFolio(t, style))) {
      BOOK_TEMPLATES[template].slots.forEach((_, index) => {
        const slot = slotForStyle(style, template, index)
        expect(slot.y + slot.h, `${template} ${index}`).toBeLessThanOrEqual(FOLIO_CLEAR_Y + 0.001)
      })
    }
    // The line itself starts no higher than a hair above that limit.
    expect(folioLine(folioSize(style)).y).toBeGreaterThan(FOLIO_CLEAR_Y - 0.2)
  })

  it('ends every sheet of the guest book, shadow included, above the line', () => {
    // The shadow of a sheet falls 1.2 mm under it, on a 210 mm page.
    const shadow = (1.2 / 210) * 100
    for (const object of GUESTBOOK_OBJECTS) {
      const layout = guestbookLayoutOf(object)
      if (layout === null) continue
      for (const { frame } of [...layout.small, layout.solo]) {
        expect(frame.y + frame.h + shadow, object).toBeLessThanOrEqual(FOLIO_CLEAR_Y + 0.001)
      }
    }
  })
})
