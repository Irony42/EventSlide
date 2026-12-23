import { describe, expect, it } from 'vitest'
import { asPhotoId, type PhotoId } from '../shared/ids'
import {
  closingPageOf,
  closingPhotoOf,
  type ClosingCandidate,
  type ClosingWords,
} from './bookClosing'
import { composeBook, type PlanPage } from './bookPlan'
import { BOOK_STYLES } from './bookOptionsV2'
import { BOOK_STYLE_DEFS } from './bookStyles'
import { COUNTS, OPTIONS, guest, makePhoto } from './testing/bookFixtures'

const id = (name: string): PhotoId => asPhotoId(name)

const page = (chapter: number | undefined, ...names: string[]): PlanPage => ({
  template: 'grid4',
  slots: names.map((name) => ({ photoId: id(name) })),
  ...(chapter === undefined ? {} : { chapter }),
})

const photos = (
  ...rows: [name: string, minute: number, width?: number, height?: number][]
): Map<PhotoId, ClosingCandidate> =>
  new Map(
    rows.map(([name, minute, width = 3000, height = 2250]) => [
      id(name),
      { width, height, createdAt: new Date(minute * 60_000) },
    ]),
  )

describe('the photograph of the last page (spec 53, P8)', () => {
  it('is the last to arrive, wherever it sits on the pages', () => {
    const plan = { pages: [page(0, 'a'), page(1, 'c', 'b')] }

    expect(closingPhotoOf(plan, photos(['a', 1], ['b', 2], ['c', 3]))).toBe('c')
  })

  it('takes the one before when the last one left the book', () => {
    const rows = photos(['a', 1], ['b', 2], ['c', 3])

    expect(closingPhotoOf({ pages: [page(0, 'a', 'b')] }, rows)).toBe('b')
  })

  it('goes back to an earlier page when the last one holds none it can use', () => {
    const plan = { pages: [page(0, 'a'), page(1, 'small', 'gone')] }

    expect(closingPhotoOf(plan, photos(['a', 1], ['small', 2, 600, 450]))).toBe('a')
  })

  it('passes over a photograph too small to fill a page in print', () => {
    const plan = { pages: [page(0, 'big', 'small')] }

    expect(closingPhotoOf(plan, photos(['big', 1], ['small', 2, 800, 600]))).toBe('big')
  })

  it('is none when nothing is big enough', () => {
    expect(closingPhotoOf({ pages: [page(0, 'a')] }, photos(['a', 1, 640, 480]))).toBeNull()
    expect(closingPhotoOf({ pages: [] }, photos())).toBeNull()
  })

  it('reads the pages that name no chapter: only an opening does', () => {
    const plan = { pages: [page(1, 'opener'), page(undefined, 'later')] }

    expect(closingPhotoOf(plan, photos(['opener', 1], ['later', 2]))).toBe('later')
  })

  it.each(BOOK_STYLES)('is the last of the evening on a composed book: %s', (style) => {
    const taken = [0, 100, 200].flatMap((start) =>
      Array.from({ length: 8 }, (_, i) =>
        makePhoto({ minute: start + i, guestId: guest(start + i), width: 3000, height: 2250 }),
      ),
    )
    const plan = composeBook({ photos: taken, messages: [], counts: COUNTS }, { ...OPTIONS, style })

    expect(closingPhotoOf(plan, new Map(taken.map((photo) => [photo.id, photo])))).toBe(
      taken.at(-1)!.id,
    )
  })
})

const WORDS: ClosingWords = {
  goodbye: null,
  endNote: null,
  endNoteRoom: { w: 147, h: 40 },
  notes: '',
  credit: 'La dernière photo, par Zoé à 1 h 18',
  mention: 'Album créé avec EventSlide',
}

const laid = (width: number, height: number, words: Partial<ClosingWords> = {}) =>
  closingPageOf(BOOK_STYLE_DEFS.classique, { width, height }, { ...WORDS, ...words })

describe('the last page (spec 53, P8)', () => {
  it.each([
    ['a 3:4 portrait', 3000, 4000],
    ['a 2:3 portrait, a third of it lost', 2000, 3000],
    ['a 3:2 landscape', 3000, 2000],
    ['a square', 2000, 2000],
  ])('fills the page with %s', (_, width, height) => {
    const closing = laid(width, height)

    expect(closing.contain).toBe(false)
    expect(closing.photo).toEqual({ x: 0, y: 0, w: 210, h: 210 })
    expect(closing.foot.kind).toBe('shade')
  })

  it.each([
    ['a 9:16 portrait', 1800, 3200],
    ['a 16:9 landscape', 3200, 1800],
  ])('keeps %s whole: the square would cut more than 34 %%', (_, width, height) => {
    const closing = laid(width, height)

    expect(closing.contain).toBe(true)
    expect(closing.foot.kind).toBe('paper')
    // Away from the cut, and above the words.
    expect(closing.photo.x).toBeGreaterThanOrEqual(15)
    const highest = Math.min(...closing.rows.map((row) => row.y))
    expect(closing.photo.y + closing.photo.h).toBeLessThanOrEqual(highest)
  })

  it('says the line of the photograph and the mention, and nothing the book does not have', () => {
    expect(laid(3000, 2250).rows.map((row) => row.kind)).toEqual(['credit', 'mention'])
  })

  it('stacks the goodbye, the host and the notes above them, inside the safe zone and apart', () => {
    const closing = laid(3000, 2250, {
      goodbye: 'À la prochaine',
      endNote: 'Merci à tous',
      notes: '2 vidéos',
    })

    expect(closing.rows.map((row) => row.kind).sort()).toEqual([
      'credit',
      'endNote',
      'goodbye',
      'mention',
      'notes',
    ])
    for (const row of closing.rows) {
      expect(row.x).toBeGreaterThanOrEqual(10)
      expect(row.x + row.w).toBeLessThanOrEqual(200)
      expect(row.y + row.h).toBeLessThanOrEqual(200)
    }
    const rows = closing.rows.filter((row) => row.kind !== 'mention').sort((a, b) => a.y - b.y)
    rows.slice(1).forEach((row, i) => {
      expect(row.y).toBeGreaterThanOrEqual(rows[i]!.y + rows[i]!.h)
    })
    // The shade starts above the highest line.
    expect(closing.foot.top).toBeLessThan(rows[0]!.y)
  })

  it("gives the host's line the room its style measures it in", () => {
    const row = laid(3000, 2250, { endNote: 'x', endNoteRoom: { w: 147, h: 40 } }).rows.find(
      (r) => r.kind === 'endNote',
    )

    expect(row).toMatchObject({ w: 147, h: 40 })
  })

  it('puts the words of Riso on a strip of paper under the photograph: it prints no transparency', () => {
    const closing = closingPageOf(BOOK_STYLE_DEFS.riso, { width: 3000, height: 2250 }, WORDS)

    expect(closing.foot.kind).toBe('paper')
    expect(closing.photo.h).toBeLessThanOrEqual(closing.foot.top)
    const highest = Math.min(...closing.rows.map((row) => row.y))
    expect(closing.foot.top).toBeLessThan(highest)
  })
})
