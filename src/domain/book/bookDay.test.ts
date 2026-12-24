import { describe, expect, it } from 'vitest'
import { asPhotoId } from '../shared/ids'
import {
  bookDayOf,
  DAY_COLUMNS,
  DAY_CROWDED_ROWS,
  DAY_MARGIN,
  DAY_ROWS,
  type BookDay,
  type BookDayInput,
  type DayLine,
  type DayPage,
} from './bookDay'
import { BOOK_DAY_TEXTS } from './bookDayTexts'
import { createDraft } from './bookDraft'
import { hostTextsOf } from './bookHostTexts'
import type { BookPhoto } from './bookInput'
import { composeBook } from './bookPlan'
import { BOOK_STYLE_DEFS } from './bookStyles'
import { COUNTS, OPTIONS, makePhoto } from './testing/bookFixtures'

const EMPTY_EDITS = createDraft(
  { photos: [], messages: [], counts: COUNTS },
  OPTIONS,
  new Date(0),
).edits

/** Spec 53, P10. 2026-06-13 18:00 UTC, minute 0 of the fixtures, is a Saturday at 20:00 in Paris. */

/** `chapters` runs of photographs `every` minutes apart, a run starting each `apart` minutes. */
const album = (
  chapters: number,
  total: number,
  { apart = 150, every = 1, from = 0, width = 1600, height = 1600 } = {},
): BookPhoto[] => {
  const each = Math.ceil(total / chapters)
  return Array.from({ length: total }, (_, i) =>
    makePhoto({
      minute: from + Math.floor(i / each) * apart + (i % each) * every,
      width,
      height,
    }),
  )
}

/** A measure without a font: a letter is 0.55 of its size wide, on a page of 595 points. */
const lineSize = ({ text, width, size, floor }: DayLine): number | null => {
  let at = size
  while (text.length * at * 0.55 > width * 5.95 && at > floor) at -= 0.5
  return text.length * at * 0.55 > width * 5.95 ? null : at
}

const inputOf = (photos: BookPhoto[], over: Partial<BookDayInput> = {}): BookDayInput => ({
  plan: composeBook(
    { photos, messages: [], counts: { ...COUNTS, photos: photos.length, photographers: 14 } },
    OPTIONS,
  ),
  style: BOOK_STYLE_DEFS.classique,
  language: 'fr',
  timeZone: 'Europe/Paris',
  lineSize,
  moments: Object.fromEntries(
    photos.map((p) => [p.id, { at: p.createdAt.getTime(), width: p.width, height: p.height }]),
  ),
  ...over,
})

const dayOf = (photos: BookPhoto[], over: Partial<BookDayInput> = {}): BookDay =>
  bookDayOf(inputOf(photos, over))!

const words = (page: DayPage): string[] => page.texts.map((t) => t.text)
const hours = (page: DayPage): string[] =>
  words(page).filter((w) => /^(\S+\. )?(\d{1,2} h|minuit)$/.test(w))
const isTimeline = (day: BookDay): boolean => day.contents.rules.length === 1

/** Columns of a page: the distinct left edges of its thumbnails. */
const columns = (page: DayPage): number => new Set(page.tiles.map((t) => t.box.x.toFixed(3))).size

const expectInPage = (page: DayPage): void => {
  const boxes = [...page.tiles.map((t) => t.box), ...page.texts.map((t) => t.box)]
  for (const box of boxes) {
    // Nothing nearer either edge than the margin: whichever side the page faces, nothing is in the fold.
    expect(box.x).toBeGreaterThanOrEqual(DAY_MARGIN - 1e-6)
    expect(box.x + box.w).toBeLessThanOrEqual(100 - DAY_MARGIN + 1e-6)
    expect(box.y).toBeGreaterThanOrEqual(0)
    // Above the running foot (spec 53, P6).
    expect(box.y + box.h).toBeLessThanOrEqual(92)
  }
}

describe('the pages of the day', () => {
  it('leaves a book of one chapter as it was: no contents page, nothing to draw', () => {
    expect(bookDayOf(inputOf(album(1, 90)))).toBeNull()
  })

  it.each([
    [12, false],
    [39, false],
    [40, true],
    [90, true],
    [250, true],
    [600, true],
  ])('of %i photographs draws the timeline: %s (the plain list under 40)', (count, timeline) => {
    const day = dayOf(album(2, count, { every: 1, apart: count + 60 }))
    expect(isTimeline(day)).toBe(timeline)
    // Under 40 photographs the second page holds the figures, without thumbnails.
    expect(day.stats!.tiles.length > 0).toBe(timeline)
    expectInPage(day.contents)
    if (day.stats !== null) expectInPage(day.stats)
  })

  /** An evening of `count` photographs over `hours`, with a long break in the middle so that it has two chapters. */
  const evening = (count: number, hours: number) =>
    Array.from({ length: count }, (_, i) =>
      makePhoto({
        minute: Math.floor((i * hours * 60) / count) + (i >= count / 2 ? 90 : 0),
        width: 1600,
        height: 1200,
      }),
    )

  it.each([
    [40, 4],
    [40, 10],
    [45, 10],
    [90, 10],
    [250, 10],
    [600, 10],
  ])('gives the thumbnails of %i photographs over %i h a real share of the page', (count, h) => {
    const day = dayOf(evening(count, h))
    const tiles = [...day.contents.tiles, ...day.stats!.tiles]
    // At least 12 mm across, and the band reaches up to the middle of the page at least.
    expect(Math.min(...tiles.map((t) => t.box.w))).toBeGreaterThan(5.9)
    expect(Math.min(...tiles.map((t) => t.box.y))).toBeLessThan(40)
    // Neither a flat strip nor a sliver.
    for (const { box } of tiles) {
      expect(box.w / box.h).toBeLessThanOrEqual(1.2 + 1e-9)
      expect(box.h / box.w).toBeLessThanOrEqual(1.35 + 1e-9)
    }
  })

  it('gives a sparse party longer slices, and larger pictures, than a crowded one', () => {
    const size = (day: BookDay) => day.contents.tiles[0]!.box.w
    expect(size(dayOf(evening(45, 4)))).toBeGreaterThan(size(dayOf(evening(90, 10))))
  })

  it('hides no photograph for the sake of larger ones, up to two hundred', () => {
    for (const count of [45, 90, 200]) {
      const day = dayOf(evening(count, 6))
      expect(day.contents.tiles.length + day.stats!.tiles.length).toBe(count)
    }
  })

  it('takes a longer slice only when it hides no more photographs than a finer one', () => {
    // A steady stream of one every three minutes, and four bursts of nine in one minute: eight stack at most.
    const minutes = [
      ...Array.from({ length: 60 }, (_, i) => i * 3),
      ...Array.from({ length: 36 }, (_, i) => 40 + Math.floor(i / 9) * 60),
    ]
    const day = dayOf(
      minutes.map((m) => makePhoto({ minute: m + (m >= 90 ? 200 : 0), width: 1600, height: 1200 })),
    )

    expect(day.contents.tiles.length + day.stats!.tiles.length).toBe(89)
  })

  it('splits the columns over two pages that each have their hours and their chapters', () => {
    const day = dayOf(album(4, 90, { every: 3 }))
    for (const page of [day.contents, day.stats!]) {
      expect(columns(page)).toBeGreaterThan(0)
      expect(columns(page)).toBeLessThanOrEqual(DAY_COLUMNS)
      expect(hours(page).length).toBeGreaterThan(0)
      expect(words(page).filter((w) => w.startsWith('page '))).not.toHaveLength(0)
    }
    expect(words(day.contents)[0]).toBe('La journée')
    expect(words(day.stats!)[0]).toBe('90\u00a0photos par 14\u00a0invités.')
  })

  it('names on the second page the chapter that runs on from the first', () => {
    // Four hours of one chapter, then a short one.
    const photos = [...album(1, 80, { every: 3 }), ...album(1, 8, { from: 330, every: 1 })]
    const day = dayOf(photos)
    expect(words(day.contents)).toContain('page 4')
    expect(words(day.stats!).filter((w) => w.startsWith('page '))).toHaveLength(2)
    expect(words(day.stats!)).toContain('page 4')
  })

  it('holds one thumbnail per photograph, eight in a column at most, the most loved first to stay', () => {
    // Fifty in the same five minutes: one column.
    const photos = album(2, 100, { every: 0 }).map((p, i) => ({
      ...p,
      reactions: (i >= 20 && i < 28) || (i >= 70 && i < 78) ? 9 : 0,
    }))
    const day = dayOf(photos)
    expect(columns(day.contents)).toBe(1)
    expect(day.contents.tiles).toHaveLength(DAY_ROWS)
    expect(new Set(day.contents.tiles.map((t) => t.photoId))).toEqual(
      new Set(photos.slice(20, 28).map((p) => p.id)),
    )
    expect(day.stats!.tiles).toHaveLength(DAY_ROWS)
  })

  it('keeps four in a column past two hundred photographs', () => {
    const day = dayOf(album(2, 250, { every: 0 }))
    expect(day.contents.tiles).toHaveLength(DAY_CROWDED_ROWS)
  })

  it('takes only the photographs the book holds: a removed one leaves, another never enters', () => {
    const photos = album(2, 60, { every: 2 })
    const input = inputOf(photos)
    const gone = photos[3]!.id
    const without = {
      ...input.plan,
      pages: input.plan.pages.map((page) => ({
        ...page,
        slots: page.slots.filter((slot) => slot.photoId !== gone),
      })),
    }
    const stranger = asPhotoId('stranger')
    const day = bookDayOf({
      ...input,
      plan: without,
      moments: {
        ...input.moments,
        [stranger]: { at: photos[0]!.createdAt.getTime(), width: 9, height: 9 },
      },
    })!
    const shown = [...day.contents.tiles, ...day.stats!.tiles].map((t) => t.photoId)
    expect(shown).toHaveLength(59)
    expect(shown).not.toContain(gone)
    expect(shown).not.toContain(stranger)
  })

  it('names a chapter by the programme or the host, and by its hour without either', () => {
    const photos = album(2, 60)
    expect(words(dayOf(photos).contents)).toContain('20 h 00')

    const input = inputOf(photos)
    const named = bookDayOf({
      ...input,
      plan: {
        ...input.plan,
        chapters: input.plan.chapters.map((c, i) =>
          i === 0 ? { ...c, programmeMomentId: 'm1' } : c,
        ),
      },
      programme: new Map([['m1', { label: 'Cérémonie', place: null }]]),
      host: { ...hostTextsOf(EMPTY_EDITS), chapters: { 1: { title: 'Le bal' } } },
    })!
    const all = [...words(named.contents), ...words(named.stats!)]
    expect(all).toContain('Cérémonie')
    expect(all).toContain('Le bal')
    expect(all).not.toContain('20 h 00')
  })

  it('reads the hours in the zone of the event, past midnight, on one party day', () => {
    // 20:00 to 01:00 in Paris.
    const day = dayOf(album(2, 60, { apart: 240, every: 2 }))
    const all = [...hours(day.contents), ...hours(day.stats!)]
    expect(all).toContain('20 h')
    expect(all).toContain('minuit')
    expect(words(day.contents)[0]).toBe('La journée')

    const elsewhere = dayOf(album(2, 60, { apart: 240, every: 2 }), {
      timeZone: 'America/Montreal',
    })
    expect(hours(elsewhere.contents)).toContain('14 h')
  })

  it('gives a party of three days longer columns, and the day beside the hour', () => {
    const day = dayOf(album(3, 90, { apart: 1440, every: 8 }))
    expect(words(day.contents)[0]).toBe('La fête')
    const all = [...hours(day.contents), ...hours(day.stats!)]
    expect(all.some((h) => h.startsWith('sam.'))).toBe(true)
    expect(all.some((h) => h.startsWith('lun.'))).toBe(true)
    // Twelve hours of photographs a day, in hours at least; the two nights are a blank column each.
    expect(columns(day.contents) + columns(day.stats!)).toBeLessThanOrEqual(2 * DAY_COLUMNS)
  })

  it('keeps one day for a party that runs on past five in the morning, without a silence', () => {
    // 20:00 to 07:48, with a silence of an hour and a half only.
    const photos = album(2, 90, { apart: 400, every: 7 })
    expect(words(dayOf(photos).contents)[0]).toBe('La journée')
  })

  /** An evening of three hours without a pause, cut into as many chapters as names, each as long. */
  const named = (titles: readonly string[]) => {
    const photos = album(2, 90)
    const input = inputOf(photos, { language: 'de' })
    const start = photos[0]!.createdAt.getTime()
    const minute = 60_000
    const chapters = titles.map((_, i) => ({
      ...input.plan.chapters[0]!,
      index: i,
      startMs: start + (i * 180 * minute) / titles.length,
      firstPage: 4 + i * 2,
    }))
    const moments = Object.fromEntries(
      photos.map((p, i) => [p.id, { at: start + i * 2 * minute, width: 1600, height: 1600 }]),
    )
    const host = {
      ...hostTextsOf(EMPTY_EDITS),
      chapters: Object.fromEntries(titles.map((title, i) => [i, { title }])),
    }
    return { ...input, moments, plan: { ...input.plan, chapters }, host }
  }

  it('shrinks the names of a page together until no word would be broken in its column', () => {
    const titles = [
      'Empfang',
      'Trauung',
      'Verabschiedung',
      'Tanz',
      'Essen',
      'Torte',
      'Reden',
      'Ende',
    ]
    const input = named(titles)
    const day = bookDayOf(input)!
    for (const page of [day.contents, day.stats!]) {
      const names = page.texts.filter((t) => titles.includes(t.text))
      expect(names.length).toBeGreaterThan(0)
      expect(new Set(names.map((t) => t.size)).size).toBe(1)
      for (const name of names)
        expect(
          lineSize({
            text: name.text,
            role: 'title',
            width: name.box.w,
            size: name.size,
            floor: name.size,
          }),
          name.text,
        ).toBe(name.size)
    }
    const long = day.contents.texts
      .concat(day.stats!.texts)
      .find((t) => t.text === 'Verabschiedung')
    expect(long!.size).toBeLessThan(18)
  })

  it('ignores a photograph of the plan that is gone from the album', () => {
    const input = inputOf(album(2, 60))
    const [gone, ...others] = Object.entries(input.moments)
    const day = bookDayOf({ ...input, moments: Object.fromEntries(others) })!
    const shown = [...day.contents.tiles, ...day.stats!.tiles].map((t) => t.photoId)
    expect(shown.length).toBeGreaterThan(0)
    expect(shown).not.toContain(gone![0])
  })

  it('keeps one order for photographs that came in at the same instant with as many hearts', () => {
    const photos = album(2, 100, { every: 0 })
    const forwards = dayOf(photos).contents.tiles.map((t) => t.photoId)
    const backwards = dayOf([...photos].reverse()).contents.tiles.map((t) => t.photoId)
    expect(backwards).toEqual(forwards)
  })

  it('names under the last column a chapter whose photographs have all left', () => {
    const input = inputOf(album(2, 60))
    const late = input.plan.chapters[1]!.startMs + 48 * 3_600_000
    const chapters = input.plan.chapters.map((c, i) => (i === 1 ? { ...c, startMs: late } : c))
    const day = bookDayOf({ ...input, plan: { ...input.plan, chapters } })!
    expect(words(day.stats!).filter((w) => w.startsWith('page '))).not.toHaveLength(0)
    expectInPage(day.stats!)
  })

  it('writes noon as twelve in English', () => {
    // From noon in Paris.
    const day = dayOf(album(2, 72, { from: -480, apart: 240, every: 4 }), { language: 'en' })
    expect([...words(day.contents), ...words(day.stats!)]).toContain('12 PM')
  })

  it('starts the second page after a silence near the middle, never with a blank column', () => {
    // A long first chapter, a silence, a shorter one.
    const photos = [...album(1, 60, { every: 3 }), ...album(1, 20, { from: 420, every: 3 })]
    const day = dayOf(photos)
    const lefts = day.stats!.tiles.map((t) => t.box.x)
    expect(Math.min(...lefts)).toBeLessThan(DAY_MARGIN + 3)
  })

  it('sends the page numbers lower when a name takes two lines', () => {
    const input = inputOf(album(2, 60))
    const host = {
      ...hostTextsOf(EMPTY_EDITS),
      chapters: { 0: { title: 'La très longue cérémonie à la mairie puis le vin d’honneur' } },
    }
    const numbers = (day: BookDay) => day.contents.texts.filter((t) => t.text.startsWith('page '))
    expect(numbers(bookDayOf({ ...input, host })!)[0]!.box.y).toBeGreaterThan(
      numbers(bookDayOf(input)!)[0]!.box.y,
    )
  })

  it('takes the smallest size for a list whose longest word holds at none', () => {
    const input = inputOf(album(2, 60))
    const host = { ...hostTextsOf(EMPTY_EDITS), chapters: { 0: { title: 'W'.repeat(200) } } }
    const day = bookDayOf({ ...input, host })!
    const line = day.contents.texts.find((t) => t.text.startsWith('WWW'))!
    expect(line.size).toBe(line.floor)
  })

  it('lists the guest book after the chapters of a small book, with no photograph of its own', () => {
    const input = inputOf(album(2, 20))
    const day = bookDayOf({ ...input, plan: { ...input.plan, guestbookPage: 30 } })!
    expect(words(day.contents)).toContain('Le livre d’or')
    expect(day.contents.tiles).toHaveLength(2)
  })

  it('lists a chapter of a small book without a photograph when it holds none', () => {
    const input = inputOf(album(2, 20))
    const late = input.plan.chapters[1]!.startMs + 48 * 3_600_000
    const chapters = input.plan.chapters.map((c, i) =>
      i === 1 ? { ...c, startMs: late, endMs: late } : c,
    )
    const day = bookDayOf({ ...input, plan: { ...input.plan, chapters } })!
    expect(day.contents.tiles).toHaveLength(1)
    expect(words(day.contents).filter((w) => w === '4' || /^\d+$/.test(w))).toHaveLength(2)
  })

  it('sets the names as a list when a word would be broken even at the smallest size', () => {
    const day = bookDayOf(
      named([
        'Mitternachtsimbissbuffet',
        'Trauung',
        'Sekt',
        'Essen',
        'Torte',
        'Reden',
        'Tanz',
        'Ende',
      ]),
    )!
    expect([...words(day.contents), ...words(day.stats!)]).toContain(
      'Mitternachtsimbissbuffet, Seite 4',
    )
  })

  it('writes Collection’s titles in capitals, for the PDF and the preview alike', () => {
    const photos = album(2, 60)
    const input = inputOf(photos, { style: BOOK_STYLE_DEFS.collection })
    const host = { ...hostTextsOf(EMPTY_EDITS), chapters: { 0: { title: 'Cérémonie' } } }
    const day = bookDayOf({ ...input, host })!
    expect(words(day.contents)).toContain('LA JOURNÉE')
    expect(words(day.contents)).toContain('CÉRÉMONIE')
    expect(words(day.contents)).toContain('page 4')
  })

  it.each([
    [90, 2, 150],
    [90, 5, 130],
    [200, 3, 260],
    [90, 3, 235],
    [90, 3, 130],
  ])(
    'keeps each hour under its own column (%i photographs, %i chapters, %i minutes apart)',
    (count, chapters, apart) => {
      const day = dayOf(album(chapters, count, { apart, every: 2 }))
      for (const page of [day.contents, day.stats!]) {
        const lefts = [...new Set(page.tiles.map((t) => t.box.x + t.box.w / 2))].sort(
          (a, b) => a - b,
        )
        // A column is as wide as the narrowest gap between two thumbnails' middles.
        const column = Math.min(...lefts.slice(1).map((x, i) => x - lefts[i]!))
        const ticks = page.texts.filter((t) => hours(page).includes(t.text))
        ticks.forEach((tick, i) => {
          const columnsFromMargin = (tick.box.x - DAY_MARGIN) / column
          expect(columnsFromMargin, tick.text).toBeCloseTo(Math.round(columnsFromMargin), 4)
          expect(tick.box.x + tick.box.w).toBeLessThanOrEqual(100 - DAY_MARGIN + 1e-6)
          const next = ticks[i + 1]
          if (next !== undefined)
            expect(tick.box.x + tick.box.w).toBeLessThanOrEqual(next.box.x + 1e-6)
        })
      }
    },
  )

  it('lists twelve chapters of long German names without one box over another', () => {
    const photos = album(2, 60)
    const input = inputOf(photos, { language: 'de' })
    const chapters = Array.from({ length: 12 }, (_, i) => ({
      ...input.plan.chapters[i < 6 ? 0 : 1]!,
      index: i,
      firstPage: 4 + i * 2,
    }))
    const titles = Object.fromEntries(
      chapters.map((_, i) => [i, { title: `Die Hochzeitsgesellschaft am Abend ${i + 10}` }]),
    )
    const day = bookDayOf({
      ...input,
      plan: { ...input.plan, chapters },
      host: { ...hostTextsOf(EMPTY_EDITS), chapters: titles },
    })!
    for (const page of [day.contents, day.stats!]) {
      expectInPage(page)
      page.texts.forEach((a, i) =>
        page.texts.slice(i + 1).forEach((b) => {
          const over =
            a.box.x < b.box.x + b.box.w - 0.01 &&
            b.box.x < a.box.x + a.box.w - 0.01 &&
            a.box.y < b.box.y + b.box.h - 0.01 &&
            b.box.y < a.box.y + a.box.h - 0.01
          expect(over, `${a.text} / ${b.text}`).toBe(false)
        }),
      )
    }
    const all = [...words(day.contents), ...words(day.stats!)].join('|')
    for (let i = 0; i < 12; i += 1) expect(all).toContain(`am Abend ${i + 10}, Seite ${4 + i * 2}`)
  })

  it('sets what is no chapter apart under a rule, at the margin of the list', () => {
    const input = inputOf(album(2, 20))
    const day = bookDayOf({ ...input, plan: { ...input.plan, guestbookPage: 30 } })!
    const line = day.contents.texts.find((t) => t.text === 'Le livre d’or')!
    expect(line.box.x).toBe(DAY_MARGIN)
    expect(day.contents.rules).toHaveLength(1)
    expect(line.box.y).toBeGreaterThan(day.contents.rules[0]!.y)
    for (const tile of day.contents.tiles) {
      expect(tile.box.y + tile.box.h).toBeLessThan(day.contents.rules[0]!.y)
    }
  })

  it('sets the figures facing the list under a heading like its own, in the same place', () => {
    for (const style of [BOOK_STYLE_DEFS.classique, BOOK_STYLE_DEFS.noir]) {
      const day = dayOf(album(2, 20), { style })
      const [list, figures] = [day.contents.texts[0]!, day.stats!.texts[0]!]
      expect(figures.box).toEqual(list.box)
      expect(figures.size).toBe(list.size)
      expect(figures.text).toBe('La soirée en chiffres')
      expect(words(day.stats!)).toContain('20')
      expectInPage(day.stats!)
    }
  })

  it('leaves a figure of zero out of the figures page', () => {
    const day = dayOf(album(2, 20))
    expect(words(day.stats!)).not.toContain('0')
  })

  it('lists a small book with the most loved photograph of each chapter', () => {
    const photos = album(2, 20)
    photos[3] = { ...photos[3]!, reactions: 5 }
    const day = dayOf(photos)
    expect(words(day.contents)[0]).toBe('Sommaire')
    expect(day.contents.tiles.map((t) => t.photoId)).toEqual([photos[3]!.id, photos[10]!.id])
  })

  it('gives La Magazine a large list and a whole page photograph instead of the timeline', () => {
    const photos = album(2, 60)
    photos[7] = { ...photos[7]!, reactions: 5 }
    const day = dayOf(photos, { style: BOOK_STYLE_DEFS.magazine, coverId: photos[0]!.id })
    expect(day.contents.tiles).toEqual([])
    expect(words(day.contents)).toContain('La journée')
    expect(day.stats).toEqual({ texts: [], rules: [], tiles: [], photo: photos[7]!.id })

    // The cover's photograph is left to the cover when another can take the page.
    const other = dayOf(photos, { style: BOOK_STYLE_DEFS.magazine, coverId: photos[7]!.id })
    expect(other.stats!.photo).not.toBe(photos[7]!.id)
  })

  it('lists the guest book among the chapters of La Magazine, without a chapter to open', () => {
    const input = inputOf(album(2, 60), { style: BOOK_STYLE_DEFS.magazine })
    const day = bookDayOf({ ...input, plan: { ...input.plan, guestbookPage: 30 } })!
    const line = day.contents.texts.find((t) => t.text === 'Le livre d’or')!
    expect(line.chapter).toBeUndefined()
    expect(day.contents.rules.length).toBeGreaterThan(3)
  })

  it('keeps La Magazine’s figures page when no photograph is big or square enough for a page', () => {
    for (const shape of [
      { width: 900, height: 900 },
      { width: 4000, height: 1500 },
    ]) {
      const day = dayOf(album(2, 60, shape), { style: BOOK_STYLE_DEFS.magazine })
      expect(day.stats!.photo).toBeNull()
      expect(words(day.stats!)[0]).toBe('La soirée en chiffres')
    }
  })

  it('draws the plain list when the plan has no figures page to carry the second half', () => {
    const input = inputOf(album(2, 60))
    const day = bookDayOf({
      ...input,
      plan: { ...input.plan, pages: input.plan.pages.filter((p) => p.template !== 'stats') },
    })!
    expect(isTimeline(day)).toBe(false)
    expect(day.stats).toBeNull()
  })
})

describe('the words of the day', () => {
  const at = (language: BookDayInput['language']) => {
    // 20:00 to 02:24 in Paris, two chapters with a pause between them.
    const day = dayOf(album(2, 72, { apart: 240, every: 4 }), { language })
    return [...words(day.contents), ...words(day.stats!)]
  }

  it.each([
    ['fr', 'La journée', ['20 h', 'minuit', '1 h'], '72 photos par 14 invités'],
    ['en', 'The day', ['8 PM', 'midnight', '1 AM'], '72 photos by 14 guests'],
    ['de', 'Der Tag', ['20 Uhr', '0 Uhr', '1 Uhr'], '72 Fotos von 14 Gästen'],
    ['es', 'El día', ['20 h', '0 h', '1 h'], '72 fotos de 14 invitados'],
    ['it', 'La giornata', ['20:00', '0:00', '1:00'], '72 foto di 14 invitati'],
    ['nl', 'De dag', ['20 uur', '0 uur', '1 uur'], '72 foto’s van 14 gasten'],
    ['pt', 'O dia', ['20h', '0h', '1h'], '72 fotos de 14 convidados'],
  ] as const)('speaks %s', (language, title, hourWords, figures) => {
    const all = at(language).map((word) => word.replaceAll('\u00a0', ' '))
    expect(all).toContain(title)
    for (const hour of hourWords) expect(all).toContain(hour)
    expect(all.some((word) => word.startsWith(figures))).toBe(true)
  })

  it.each([
    ['fr', '1 photo par 1 invité, 1 cœur et 1 mot.'],
    ['en', '1 photo by 1 guest, 1 heart and 1 message.'],
    ['de', '1 Foto von 1 Gast, 1 Herz und 1 Nachricht.'],
    ['es', '1 foto de 1 invitado, 1 corazón y 1 mensaje.'],
    ['it', '1 foto di 1 invitato, 1 cuore e 1 messaggio.'],
    ['nl', '1 foto van 1 gast, 1 hartje en 1 berichtje.'],
    ['pt', '1 foto de 1 convidado, 1 coração e 1 mensagem.'],
  ] as const)('counts one in %s', (language, sentence) => {
    const one = { photos: 1, guests: 1, hearts: 1, messages: 1 }
    expect(BOOK_DAY_TEXTS[language].sentence(one).replaceAll('\u00a0', ' ')).toBe(sentence)
  })

  it('leaves out a figure of zero', () => {
    const none = { photos: 2, guests: 0, hearts: 0, messages: 0 }
    expect(BOOK_DAY_TEXTS.en.sentence(none)).toBe('2\u00a0photos.')
  })
})

/** Spec 53, P16: the preview opens a chapter's title from where the day writes it. */
describe('an event spread over more days than the two pages have columns', () => {
  /** `days` days of eight photographs, one day out of `every`. */
  const spread = (days: number, every: number): BookPhoto[] =>
    Array.from({ length: days * 8 }, (_, i) =>
      makePhoto({ minute: Math.floor(i / 8) * every * 1440 + (i % 8), width: 1600, height: 1600 }),
    )

  it.each([
    ['44 days in a row', 44, 1, true],
    ['45 days in a row', 45, 1, false],
    ['22 weekly evenings', 22, 7, true],
    ['23 weekly evenings', 23, 7, false],
    ['a year of weekly evenings', 52, 7, false],
  ])('%s: draws the band while it fits, then the plain list', (_, days, every, band) => {
    const day = dayOf(spread(days, every))
    expect(isTimeline(day)).toBe(band)
    expect(day.stats).not.toBeNull()
    expect(day.stats!.photo).toBeNull()
    expectInPage(day.contents)
    expectInPage(day.stats!)
  })
})

describe('the chapter a line of the day stands for', () => {
  const namedOf = (page: DayPage): [string, number][] =>
    page.texts.flatMap((t) => (t.chapter === undefined ? [] : [[t.text, t.chapter]]))

  it.each([
    ['the timeline', 90, BOOK_STYLE_DEFS.classique],
    ['the plain list', 20, BOOK_STYLE_DEFS.classique],
    ['La Magazine’s list', 60, BOOK_STYLE_DEFS.magazine],
  ])('marks the name and the page of each chapter in %s, and nothing else', (_, count, style) => {
    const input = inputOf(album(2, count), { style })
    const host = { ...hostTextsOf(EMPTY_EDITS), chapters: { 0: { title: 'A' }, 1: { title: 'B' } } }
    const day = bookDayOf({ ...input, host })!
    const named = [...namedOf(day.contents), ...namedOf(day.stats ?? day.contents)]
    expect(new Set(named.map(([, chapter]) => chapter))).toEqual(new Set([0, 1]))
    for (const [line, chapter] of named) {
      expect(line).toMatch(chapter === 0 ? /^(A$|A,|p\.|page|\d)/i : /^(B$|B,|p\.|page|\d)/i)
    }
    expect(day.contents.texts[0]!.chapter).toBeUndefined()
  })

  it('marks the names set as a list under the timeline', () => {
    const input = inputOf(album(2, 90))
    const host = {
      ...hostTextsOf(EMPTY_EDITS),
      chapters: { 0: { title: 'Un très long nom de premier chapitre indécoupable' } },
    }
    const day = bookDayOf({ ...input, host, lineSize: () => null })!
    expect(namedOf(day.contents).some(([line]) => line.startsWith('Un très long'))).toBe(true)
  })
})
