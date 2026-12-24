import { describe, expect, it } from 'vitest'
import { messagePhotoOf } from './bookMessagePhoto'
import { guest, makePhoto } from './testing/bookFixtures'
import type { PhotoId } from '../shared/ids'

const mine = makePhoto({ guestId: guest(1), minute: 1 })
const loved = makePhoto({ guestId: guest(1), minute: 2 })
const theirs = makePhoto({ guestId: guest(2), minute: 3 })
const unplaced = makePhoto({ guestId: guest(1), minute: 4 })
const photos = [mine, loved, theirs, unplaced]

const book = (over: { removed?: PhotoId[]; showAuthors?: boolean; lovedHearts?: number } = {}) => ({
  plan: {
    pages: [
      {
        template: 'grid4' as const,
        slots: [mine, loved, theirs].map((photo) => ({ photoId: photo.id })),
      },
    ],
    hearts: { [loved.id]: over.lovedHearts ?? 5, [theirs.id]: 9, [unplaced.id]: 20 },
  },
  photos,
  removed: new Set(over.removed ?? []),
  showAuthors: over.showAuthors ?? true,
})

describe('the photograph under a message that has its page', () => {
  it('is the most loved one of the same guest among those in the book', () => {
    expect(messagePhotoOf(guest(1), book())?.id).toBe(loved.id)
  })

  it('takes the earliest of photographs as loved as each other', () => {
    expect(messagePhotoOf(guest(1), book({ lovedHearts: 0 }))?.id).toBe(mine.id)
  })

  it('takes the first by identifier of two taken at the same moment, whatever their order', () => {
    const [first, second] = [makePhoto({ guestId: guest(1) }), makePhoto({ guestId: guest(1) })]
      .map((photo) => ({ ...photo, createdAt: mine.createdAt }))
      .sort((a, b) => a.id.localeCompare(b.id))
    const given = book()
    const slots = [first!, second!].map((photo) => ({ photoId: photo.id }))

    const chosen = messagePhotoOf(guest(1), {
      ...given,
      plan: { pages: [{ template: 'grid4', slots }], hearts: {} },
      photos: [second!, first!],
    })

    expect(chosen?.id).toBe(first!.id)
  })

  it('leaves out the photograph the host took out', () => {
    expect(messagePhotoOf(guest(1), book({ removed: [loved.id] }))?.id).toBe(mine.id)
  })

  it('is none for an anonymous guest', () => {
    expect(messagePhotoOf(null, book())).toBeNull()
  })

  it('is none when the names are hidden', () => {
    expect(messagePhotoOf(guest(1), book({ showAuthors: false }))).toBeNull()
  })

  it('is none for a guest with no photograph in the book', () => {
    expect(messagePhotoOf(guest(7), book())).toBeNull()
  })
})
