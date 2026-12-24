import { describe, expect, it } from 'vitest'
import { asPhotoId, type PhotoId } from '../shared/ids'
import { backCoverLayoutOf, frontCoverLayoutOf, ROLL_FRAMES } from './bookCoverDesign'
import { coverPhotosOf, pickBackPhoto, pickRollPhotos } from './bookCoverPhotos'
import type { BookPlan, PlanPage } from './bookPlan'
import { BOOK_STYLE_DEFS } from './bookStyles'
import { resolveStyleDef } from './bookStyleResolve'

const id = (n: number): PhotoId => asPhotoId(`p${String(n).padStart(3, '0')}`)
const ids = (from: number, to: number): PhotoId[] =>
  Array.from({ length: to - from + 1 }, (_, i) => id(from + i))

/** A page of one chapter: the photograph's number is its place in the order of arrival. */
const page = (chapter: number, photos: PhotoId[], extra: Partial<PlanPage> = {}): PlanPage => ({
  template: 'grid4',
  chapter,
  slots: photos.map((photoId) => ({ photoId })),
  ...extra,
})

const planOf = (pages: PlanPage[], hearts: Record<string, number> = {}): BookPlan =>
  ({ pages, hearts }) as unknown as BookPlan

const rank: Record<string, number> = Object.fromEntries(
  Array.from({ length: 200 }, (_, i) => [id(i + 1), i + 1]),
)

/** Three chapters of 20 photographs. */
const threeChapters = (hearts: Record<string, number> = {}): BookPlan =>
  planOf([page(0, ids(1, 20)), page(1, ids(21, 40)), page(2, ids(41, 60))], hearts)

describe('the roll of the Planche-contact cover (spec 53, P11)', () => {
  it('shows twelve photographs, the cover photograph among them, in order of arrival', () => {
    const roll = pickRollPhotos(threeChapters(), id(33), rank)

    expect(roll).toHaveLength(ROLL_FRAMES)
    expect(roll).toContain(id(33))
    expect(roll).toEqual([...roll].sort((a, b) => rank[a]! - rank[b]!))
    expect(new Set(roll).size).toBe(ROLL_FRAMES)
  })

  it('takes the most loved ones, spread over the chapters rather than all from one', () => {
    // Chapter 0 holds every heart but two: it must not take every frame.
    const hearts = Object.fromEntries(ids(1, 20).map((photo, i) => [photo, 20 - i + 5]))
    const roll = pickRollPhotos(threeChapters({ ...hearts, [id(59)]: 3, [id(39)]: 2 }), id(1), rank)

    expect(roll.filter((photo) => rank[photo]! <= 20)).toHaveLength(5)
    expect(roll.filter((photo) => rank[photo]! > 20 && rank[photo]! <= 40)).toHaveLength(4)
    expect(roll.filter((photo) => rank[photo]! > 40)).toHaveLength(3)
    expect(roll).toEqual(expect.arrayContaining([id(59), id(39), id(2), id(5)]))
  })

  it('gives the last frames of a turn to the most loved candidates of that turn', () => {
    // Five chapters and eleven free frames: two full turns, then one frame for the best of the third.
    const plan = planOf(
      [0, 1, 2, 3, 4].map((chapter) => page(chapter, ids(chapter * 10 + 1, chapter * 10 + 10))),
      { [id(41)]: 9, [id(42)]: 8, [id(43)]: 7 },
    )

    const roll = pickRollPhotos(plan, id(100), rank)

    expect(roll).toContain(id(43))
    expect(roll).not.toContain(id(3))
  })

  it('shows every photograph of a book with fewer than twelve, and counts none twice', () => {
    const plan = planOf([
      page(0, ids(1, 3)),
      page(0, [id(2), id(1)], { template: 'favourites' }),
      page(0, [id(3)], { template: 'full' }),
    ])

    expect(pickRollPhotos(plan, id(2), rank)).toEqual([id(1), id(2), id(3)])
  })

  it('drops a photograph the host took out of the pages', () => {
    const plan = planOf([page(0, [id(1), id(3)])])

    expect(pickRollPhotos(plan, id(1), rank)).not.toContain(id(2))
  })
})

describe('a book without a cover photograph or an order of arrival (spec 53, P11)', () => {
  it('fills the roll from the chapters alone when there is no cover photograph', () => {
    const roll = pickRollPhotos(threeChapters(), null, rank)

    expect(roll).toHaveLength(ROLL_FRAMES)
    expect(roll).toContain(id(1))
  })

  it('puts a photograph of unknown arrival after the ranked ones on the roll, and before them for the back', () => {
    const plan = planOf([page(0, [id(300), id(2), id(301)])])

    expect(pickRollPhotos(plan, null, rank)).toEqual([id(2), id(300), id(301)])
    expect(pickBackPhoto(plan, null, rank, null)).toBe(id(2))
  })
})

describe('the photograph of the back cover (spec 53, P11)', () => {
  it('is the last of the evening that is not already the cover', () => {
    expect(pickBackPhoto(threeChapters(), id(60), rank, null)).toBe(id(59))
    expect(pickBackPhoto(threeChapters(), id(1), rank, null)).toBe(id(60))
  })

  it('leaves the closing page’s photograph and the cover’s to their pages', () => {
    expect(pickBackPhoto(threeChapters(), id(1), rank, id(60))).toBe(id(59))
    expect(pickBackPhoto(threeChapters(), id(59), rank, id(60))).toBe(id(58))
  })

  it('shows none when the cover and the closing page hold every photograph', () => {
    const plan = planOf([page(0, [id(1), id(2)])])
    expect(pickBackPhoto(plan, id(1), rank, id(2))).toBeNull()
  })

  it('is none when the book has no other photograph', () => {
    expect(pickBackPhoto(planOf([page(0, [id(1)])]), id(1), rank, null)).toBeNull()
  })
})

describe('which covers change (spec 53, P11)', () => {
  it('is the style’s own cover: a cover the host picked keeps its old drawing', () => {
    expect(frontCoverLayoutOf(BOOK_STYLE_DEFS.classique)?.kind).toBe('classic')
    expect(frontCoverLayoutOf(BOOK_STYLE_DEFS.noir)?.kind).toBe('noir')
    expect(frontCoverLayoutOf(BOOK_STYLE_DEFS.planche)?.kind).toBe('planche')
    for (const [style, cover] of [
      ['classique', 'cloth'],
      ['classique', 'roll'],
      ['noir', 'plain'],
      ['planche', 'masthead'],
    ] as const) {
      const picked = resolveStyleDef(style, { cover })
      expect(frontCoverLayoutOf(picked)).toBeNull()
      expect(backCoverLayoutOf(picked)).toBeNull()
      expect(coverPhotosOf(threeChapters(), picked, id(1), rank, null)).toEqual({
        roll: [],
        back: null,
      })
    }
  })

  it('gives the other styles the photograph of the back, and no roll', () => {
    const photos = coverPhotosOf(threeChapters(), BOOK_STYLE_DEFS.gazette, id(1), rank, null)

    expect(photos).toEqual({ roll: [], back: id(60) })
    expect(
      coverPhotosOf(threeChapters(), BOOK_STYLE_DEFS.planche, id(1), rank, null).roll,
    ).toHaveLength(12)
  })
})
