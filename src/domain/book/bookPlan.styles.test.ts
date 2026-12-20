import { describe, expect, it } from 'vitest'
import { byArrival, type BookInput, type BookPhoto } from './bookInput'
import { BOOK_STYLES, type BookOptionsV2 } from './bookOptionsV2'
import { bookNumbers, composeBook, regularSample, stickerCellsOf, type PlanPage } from './bookPlan'
import { COLLECTION_TOKENS, PLANCHE_TOKENS } from './bookStyles'
import { BOOK_TEMPLATES, CONTACT_STRIP, pageCountOf } from './bookTemplates'
import { COUNTS, OPTIONS, generateAlbum, makePhoto, seeded } from './testing/bookFixtures'

/** Spec 46, 7.2 and 7.4: Planche-contact and Collection (B3), and the rule every style keeps. */

const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1)

const inputOf = (photos: BookPhoto[]): BookInput => ({
  photos,
  messages: [],
  counts: { ...COUNTS, photos: photos.length },
})

const album = (count: number, hearts: (i: number) => number = () => 0): BookPhoto[] =>
  Array.from({ length: count }, (_, i) => makePhoto({ minute: i, reactions: hearts(i) }))

const idsOn = (pages: readonly PlanPage[]): string[] =>
  pages.flatMap((page) => page.slots.map((slot) => slot.photoId))

describe('every selected photograph is in the book, in every style', () => {
  it.each(BOOK_STYLES)('%s: at least once, whatever the selection and the options', (style) => {
    for (const seed of SEEDS) {
      const { photos, messages } = generateAlbum(seed)
      const random = seeded(seed * 31)
      const options: BookOptionsV2 = {
        ...OPTIONS,
        style,
        selection: random() < 0.5 ? { kind: 'all' } : { kind: 'best', target: 60 },
        includeGuestbook: random() < 0.5,
        emptyCases: random() < 0.5,
      }
      const input: BookInput = {
        photos,
        messages,
        counts: { ...COUNTS, messages: messages.length },
      }
      const plan = composeBook(input, options)
      const shown = new Set(idsOn(plan.pages.filter((page) => page.template !== 'favourites')))
      expect(shown.size, `${style} seed ${seed}`).toBe(plan.selectedCount)
      if (options.selection.kind === 'all') expect(shown.size).toBe(photos.length)
    }
  })
})

describe('regularSample', () => {
  it('keeps everything up to the size, and takes a step of n / size beyond it', () => {
    const items = Array.from({ length: 100 }, (_, i) => i)
    expect(regularSample(items.slice(0, 36), 36)).toEqual(items.slice(0, 36))
    expect(regularSample(items.slice(0, 10), 36)).toEqual(items.slice(0, 10))
    const taken = regularSample(items, 36)
    expect(taken).toHaveLength(36)
    expect(taken[0]).toBe(0)
    expect(new Set(taken).size).toBe(36)
    expect(taken.every((item, i) => i === 0 || item > taken[i - 1]!)).toBe(true)
    expect(taken.at(-1)).toBe(97)
  })

  it('never takes the same item twice, nor goes past the end, from 37 items to a thousand', () => {
    for (let n = 37; n <= 1000; n += 1) {
      const taken = regularSample(
        Array.from({ length: n }, (_, i) => i),
        36,
      )
      expect(new Set(taken).size, `n ${n}`).toBe(36)
      expect(taken.at(-1)!, `n ${n}`).toBeLessThan(n)
    }
  })
})

describe('Planche-contact', () => {
  const planche = (photos: BookPhoto[], over: Partial<BookOptionsV2> = {}) =>
    composeBook(inputOf(photos), { ...OPTIONS, style: 'planche', ...over })

  it('opens the chapter on a sheet of 36 views at most, sampled evenly, and the sheet is the only photograph page of a small chapter', () => {
    const plan = planche(album(20))
    const sheets = plan.pages.filter((page) => page.template === 'contactSheet')
    expect(sheets).toHaveLength(1)
    expect(sheets[0]!.slots).toHaveLength(20)
    expect(plan.pages.map((page) => page.template)).toEqual([
      'title',
      'stats',
      'contactSheet',
      'blank',
      'thanks',
      'end',
    ])

    const long = planche(album(200)).pages.find((page) => page.template === 'contactSheet')!
    expect(long.slots).toHaveLength(PLANCHE_TOKENS.views)
    expect(BOOK_TEMPLATES.contactSheet.slots).toHaveLength(PLANCHE_TOKENS.views)
  })

  it('circles the loved views of the sheet and enlarges exactly those on the pages after it', () => {
    const plan = planche(album(30, (i) => (i === 4 ? 7 : i === 11 ? 3 : 0)))
    const sheet = plan.pages.find((page) => page.template === 'contactSheet')!
    const circled = sheet.circled!
    expect(circled).toHaveLength(2)
    const sheetIds = idsOn([sheet])
    for (const id of circled) expect(sheetIds).toContain(id)
    const after = plan.pages.slice(plan.pages.indexOf(sheet) + 1, -2)
    expect(idsOn(after).sort()).toEqual([...circled].sort())
  })

  it('circles at most six views, the most loved ones', () => {
    const plan = planche(album(30, (i) => i + 1))
    const circled = plan.pages.find((page) => page.template === 'contactSheet')!.circled!
    expect(circled).toHaveLength(PLANCHE_TOKENS.circles)
    expect(circled.map((id) => Number(id.slice(-5))).every((n) => n > 0)).toBe(true)
  })

  it('lets the photographs the sheet did not take follow on pages of their own', () => {
    const plan = planche(album(100))
    const sheet = plan.pages.find((page) => page.template === 'contactSheet')!
    const onSheet = new Set(idsOn([sheet]))
    const following = idsOn(plan.pages.slice(plan.pages.indexOf(sheet) + 1, -2))
    expect(following).toHaveLength(100 - onSheet.size)
    for (const id of following) expect(onSheet.has(id)).toBe(false)
    const templates = plan.pages
      .slice(plan.pages.indexOf(sheet) + 1, -2)
      .map((page) => page.template)
    expect(templates.every((template) => template !== 'contactSheet')).toBe(true)
  })

  it('opens each chapter with its own sheet, on an even page', () => {
    const { photos } = generateAlbum(11)
    const plan = planche(photos)
    const sheets = plan.pages.filter((page) => page.template === 'contactSheet')
    expect(sheets.map((page) => page.chapter)).toEqual(
      plan.chapters.map((chapter) => chapter.index),
    )
    let page = 1
    const at: number[] = []
    for (const p of plan.pages) {
      if (p.template === 'contactSheet') at.push(page)
      page += BOOK_TEMPLATES[p.template].span
    }
    if (plan.chapters.length >= 2) {
      expect(at).toEqual(plan.chapters.map((chapter) => chapter.firstPage))
      for (const n of at) expect(n % 2).toBe(0)
    }
    expect(pageCountOf(plan.pages) % 2).toBe(0)
  })

  it('is the same plan twice', () => {
    const { photos } = generateAlbum(5)
    expect(planche(photos)).toEqual(planche([...photos].reverse()))
  })
})

describe('Collection', () => {
  const collection = (photos: BookPhoto[], over: Partial<BookOptionsV2> = {}) =>
    composeBook(inputOf(photos), { ...OPTIONS, style: 'collection', ...over })

  it('stacks stickers six to a page, then four, and gives a starred photograph a page of its own', () => {
    const photos = album(26)
    photos[3] = { ...photos[3]!, highlighted: true }
    const plan = collection(photos)
    const templates = plan.pages.map((page) => page.template)
    expect(templates).toContain('sticker6')
    expect(templates).toContain('grid4')
    const starred = plan.pages.find((page) =>
      page.slots.some((slot) => slot.photoId === photos[3]!.id),
    )!
    expect(starred.slots).toHaveLength(1)
    for (const page of plan.pages) {
      if (page.template === 'sticker6')
        expect(page.slots.length).toBeLessThanOrEqual(COLLECTION_TOKENS.cells)
    }
  })

  it('leaves no case empty unless the host asked, and then only for photographs the selection did not keep', () => {
    const { photos } = generateAlbum(8)
    const options: Partial<BookOptionsV2> = { selection: { kind: 'best', target: 60 } }
    const off = collection(photos, options)
    expect(off.pages.some((page) => page.empties !== undefined)).toBe(false)

    const on = collection(photos, { ...options, emptyCases: true })
    const input = inputOf(photos)
    const { photoNumbers, selectionNumbers } = bookNumbers(on, input.photos)
    const kept = new Set(Object.values(selectionNumbers).length === 0 ? [] : idsOn(on.pages))
    const keptNumbers = new Set([...kept].map((id) => photoNumbers[id]!))
    const empties = on.pages.flatMap((page) => page.empties ?? [])
    for (const number of empties) {
      expect(keptNumbers.has(number)).toBe(false)
      expect(number).toBeGreaterThanOrEqual(1)
      expect(number).toBeLessThanOrEqual(photos.length)
    }
    expect(new Set(empties).size).toBe(empties.length)
    // Every selected photograph is still there, whatever the holes.
    expect(new Set(idsOn(on.pages.filter((page) => page.template !== 'favourites'))).size).toBe(
      on.selectedCount,
    )
    expect(empties.length).toBeLessThanOrEqual(on.selectedCount)
  })

  it('can make a page of empty cases only (a run of six numbers or more left out), and shares the cases between chapters', () => {
    const photos = album(400, (i) => (i % 97 === 0 ? 9 : 0))
    const plan = collection(photos, { selection: { kind: 'best', target: 60 }, emptyCases: true })
    const onlyEmpty = plan.pages.filter(
      (page) => page.template === 'sticker6' && page.slots.length === 0,
    )
    expect(onlyEmpty.length).toBeGreaterThan(0)
    for (const page of onlyEmpty) expect(page.empties!.length).toBeGreaterThan(0)
    const { photoNumbers } = bookNumbers(plan, photos)
    // The cells a page shows are still in number order and never repeat a number.
    const shown = plan.pages
      .filter((page) => page.template !== 'favourites')
      .flatMap((page) => [
        ...page.slots.map((s) => photoNumbers[s.photoId]!),
        ...(page.empties ?? []),
      ])
    expect(new Set(shown).size).toBe(shown.length)
    // A chapter has at most as many empty cases as photographs: the first one does not spend them all.
    const bounds = plan.chapters.map(
      (chapter, i) => [chapter.firstPage, plan.chapters[i + 1]?.firstPage ?? Infinity] as const,
    )
    plan.chapters.forEach((chapter, i) => {
      const [from, to] = bounds[i]!
      const empties = plan.pages
        .slice(from, to === Infinity ? undefined : to)
        .reduce((n, page) => n + (page.empties?.length ?? 0), 0)
      expect(empties, `chapter ${i}`).toBeLessThanOrEqual(chapter.photoCount)
    })
  })

  it('has no empty case at all when the selection kept every photograph', () => {
    const photos = album(40)
    const plan = collection(photos, { emptyCases: true })
    expect(plan.pages.some((page) => page.empties !== undefined)).toBe(false)
  })

  it('keeps the cells of a page to six, photographs and empty cases together, in number order', () => {
    const { photos } = generateAlbum(21)
    const plan = collection(photos, { selection: { kind: 'best', target: 60 }, emptyCases: true })
    const { photoNumbers } = bookNumbers(plan, photos)
    for (const page of plan.pages.filter((p) => p.template === 'sticker6')) {
      const numbers = [
        ...page.slots.map((slot) => photoNumbers[slot.photoId]!),
        ...(page.empties ?? []),
      ]
      expect(numbers.length).toBeLessThanOrEqual(COLLECTION_TOKENS.cells)
      expect(new Set(numbers).size).toBe(numbers.length)
      const photoNumberList = page.slots.map((slot) => photoNumbers[slot.photoId]!)
      expect(photoNumberList).toEqual([...photoNumberList].sort((a, b) => a - b))
    }
  })

  it('numbers by arrival, so a photograph keeps its number whatever the selection', () => {
    const { photos } = generateAlbum(8)
    const all = collection(photos)
    const best = collection(photos, { selection: { kind: 'best', target: 60 } })
    const a = bookNumbers(all, photos).photoNumbers
    const b = bookNumbers(best, photos).photoNumbers
    expect(b).toEqual(a)
    const sorted = [...photos].sort(byArrival)
    expect(a[sorted[0]!.id]).toBe(1)
  })
})

describe('stickerCellsOf', () => {
  it('puts the photographs and the empty cases in number order, and a photograph with no number first', () => {
    const page = {
      slots: [
        { photoId: 'a' as never, role: 'grid' as never },
        { photoId: 'b' as never, role: 'grid' as never },
      ],
      empties: [4],
    }
    const cells = stickerCellsOf(page as never, { a: 5 })
    expect(cells).toEqual([
      { kind: 'photo', index: 1, number: 0 },
      { kind: 'empty', number: 4 },
      { kind: 'photo', index: 0, number: 5 },
    ])
    expect(stickerCellsOf({ slots: [] } as never, {})).toEqual([])
  })
})

describe('the contact strips', () => {
  it('stack down the page, one pitch apart', () => {
    expect(CONTACT_STRIP.y(1) - CONTACT_STRIP.y(0)).toBeCloseTo(
      CONTACT_STRIP.h + (2.2 / 210) * 100,
      1,
    )
  })
})

describe('the budget of empty cases', () => {
  it('never goes over the number of kept photographs, however many the selection left out', () => {
    const photos: BookPhoto[] = []
    for (let seed = 1; photos.length < 700; seed += 1) photos.push(...generateAlbum(seed).photos)
    const unique = photos.map((photo, i) => ({ ...photo, id: `u-${i}` as BookPhoto['id'] }))
    const plan = composeBook(inputOf(unique), {
      ...OPTIONS,
      style: 'collection',
      selection: { kind: 'best', target: 60 },
      emptyCases: true,
    })
    const empties = plan.pages.flatMap((page) => page.empties ?? [])
    expect(unique.length - plan.selectedCount).toBeGreaterThan(plan.selectedCount)
    expect(empties.length).toBeGreaterThan(0)
    expect(empties.length).toBeLessThanOrEqual(plan.selectedCount)
  })
})

describe('the opener of the host composes the chapters (spec 49, PR 2)', () => {
  const photos = Array.from({ length: 16 }, (_, i) => makePhoto({ minute: i * 2 })).concat(
    Array.from({ length: 10 }, (_, i) => makePhoto({ minute: 600 + i * 2 })),
  )
  const compose = (style: BookOptionsV2['style'], opener?: BookOptionsV2['opener']) =>
    composeBook(inputOf(photos), {
      ...OPTIONS,
      style,
      includeGuestbook: false,
      ...(opener === undefined ? {} : { opener }),
    })

  it('lays chapters out as contact sheets when `contact` is chosen on a style that does not', () => {
    expect(compose('classique').pages.some((p) => p.template === 'contactSheet')).toBe(false)
    expect(compose('classique', 'contact').pages.some((p) => p.template === 'contactSheet')).toBe(
      true,
    )
  })

  it('puts the lead photograph on the chapter page when `bandeau` is chosen on another style', () => {
    const chapter = (p: PlanPage) => p.template === 'chapter'
    expect(
      compose('classique')
        .pages.filter(chapter)
        .every((p) => p.slots.length === 0),
    ).toBe(true)
    expect(
      compose('classique', 'bandeau')
        .pages.filter(chapter)
        .every((p) => p.slots.length === 1),
    ).toBe(true)
  })

  it('composes `hour` and `tab` as the plain text page (no photograph on it), as `auto` does', () => {
    for (const opener of ['hour', 'tab'] as const) {
      expect(compose('classique', opener).pages).toEqual(compose('classique').pages)
    }
  })

  it('takes the layout of `auto` back from a style whose own opener is contact sheets', () => {
    expect(compose('planche', 'hour').pages.some((p) => p.template === 'contactSheet')).toBe(false)
  })
})
