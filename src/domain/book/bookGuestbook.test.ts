import { describe, expect, it } from 'vitest'
import {
  COLUMNS_BUDGET,
  COLUMNS_PER_PAGE,
  GUESTBOOK_OBJECTS,
  guestbookLayoutOf,
  guestbookObjectOf,
  guestbookPlacesFor,
  messagePagesFor,
  placeCapacity,
  smallCapacity,
  type GuestbookDrawnObject,
} from './bookGuestbook'
import { BOOK_GUESTBOOKS, BOOK_STYLES } from './bookOptionsV2'

const DRAWN = GUESTBOOK_OBJECTS.filter(
  (o): o is GuestbookDrawnObject => o !== 'plain' && o !== 'gazette',
)
const messages = (...lengths: number[]) => lengths.map((length, i) => ({ id: `m${i + 1}`, length }))

describe('guestbookObjectOf', () => {
  it.each(BOOK_STYLES)('is the style’s own look when nothing is chosen, %s', (style) => {
    const own = style === 'gazette' ? 'gazette' : 'plain'
    expect(guestbookObjectOf(style, undefined)).toBe(own)
    expect(guestbookObjectOf(style, 'auto')).toBe(own)
  })

  it('takes the host’s object, except columns on La Gazette, which already is columns', () => {
    expect(guestbookObjectOf('noir', 'postcards')).toBe('postcards')
    expect(guestbookObjectOf('classique', 'columns')).toBe('columns')
    expect(guestbookObjectOf('gazette', 'columns')).toBe('gazette')
    expect(guestbookObjectOf('gazette', 'cards')).toBe('cards')
  })

  it('has an object for every choice the host can make', () => {
    for (const choice of BOOK_GUESTBOOKS.filter((c) => c !== 'auto')) {
      expect(guestbookLayoutOf(guestbookObjectOf('classique', choice))).not.toBeNull()
    }
  })
})

describe('guestbookLayoutOf', () => {
  it('has no geometry for the two looks drawn from the page template', () => {
    expect(guestbookLayoutOf('plain')).toBeNull()
    expect(guestbookLayoutOf('gazette')).toBeNull()
  })

  it.each(DRAWN)(
    'keeps every %s place on the page, text and author inside their frame',
    (object) => {
      const layout = guestbookLayoutOf(object)!
      for (const place of [...layout.small, layout.solo]) {
        for (const box of [place.frame, place.text]) {
          expect(box.x).toBeGreaterThanOrEqual(0)
          expect(box.y).toBeGreaterThanOrEqual(0)
          expect(box.x + box.w).toBeLessThanOrEqual(100)
          expect(box.y + box.h).toBeLessThanOrEqual(100)
        }
        if (!layout.flow) {
          expect(place.text.x).toBeGreaterThanOrEqual(place.frame.x)
          expect(place.text.y + place.text.h).toBeLessThanOrEqual(place.frame.y + place.frame.h)
          expect(place.author.y + place.author.h).toBeLessThanOrEqual(place.frame.y + place.frame.h)
          // The author line never overlaps the message (below it, or beside it on a postcard).
          const a = place.author
          const t = place.text
          const apart = a.y >= t.y + t.h - 0.01 || a.x >= t.x + t.w - 0.01
          expect(apart).toBe(true)
        }
      }
    },
  )

  it.each(DRAWN.filter((o) => o !== 'columns'))(
    'never overlaps two small %s places, nor the heading',
    (object) => {
      const { small, heading } = guestbookLayoutOf(object)!
      small.forEach((a, i) => {
        expect(a.frame.y).toBeGreaterThanOrEqual(heading.y + heading.h - 0.01)
        small.slice(i + 1).forEach((b) => {
          const apart =
            a.frame.x + a.frame.w <= b.frame.x ||
            b.frame.x + b.frame.w <= a.frame.x ||
            a.frame.y + a.frame.h <= b.frame.y ||
            b.frame.y + b.frame.h <= a.frame.y
          expect(apart).toBe(true)
        })
      })
    },
  )
})

describe('guestbookPlacesFor', () => {
  const postcards = guestbookLayoutOf('postcards')!

  it('is the solo place for one message, and the first small places for several', () => {
    expect(guestbookPlacesFor(postcards, 1)).toEqual([postcards.solo])
    expect(guestbookPlacesFor(postcards, 0)).toEqual([postcards.solo])
    expect(guestbookPlacesFor(postcards, 2)).toEqual(postcards.small)
    expect(guestbookPlacesFor(guestbookLayoutOf('cards')!, 3)).toHaveLength(3)
  })

  it('is always the one place of a flow', () => {
    const columns = guestbookLayoutOf('columns')!
    expect(guestbookPlacesFor(columns, 5)).toEqual([columns.solo])
  })
})

describe('placeCapacity', () => {
  it('grows with the box and is a count of characters, never a guess upward', () => {
    const cards = guestbookLayoutOf('cards')!
    expect(placeCapacity(cards.solo.text)).toBeGreaterThan(placeCapacity(cards.small[0]!.text))
    expect(placeCapacity(cards.small[0]!.text)).toBeLessThan(500)
  })

  it('holds a 500-character message in every solo place, as a conservative count (capitals, wide faces)', () => {
    for (const object of DRAWN.filter((o) => o !== 'columns')) {
      expect(placeCapacity(guestbookLayoutOf(object)!.solo.text)).toBeGreaterThanOrEqual(500)
    }
  })
})

describe('messagePagesFor', () => {
  const cards = guestbookLayoutOf('cards')!

  it('fills the small places of a page in order', () => {
    expect(messagePagesFor(messages(50, 60, 70, 80, 90), cards)).toEqual([
      ['m1', 'm2', 'm3', 'm4'],
      ['m5'],
    ])
  })

  it('puts a message too long for a small place alone on its page, and goes on after it', () => {
    const long = smallCapacity(cards) + 1
    expect(messagePagesFor(messages(50, 60, long, 80), cards)).toEqual([
      ['m1', 'm2'],
      ['m3'],
      ['m4'],
    ])
    expect(messagePagesFor(messages(long, 50), cards)).toEqual([['m1'], ['m2']])
  })

  it('keeps a message that just fits a small place with the others', () => {
    expect(messagePagesFor(messages(smallCapacity(cards), 50), cards)).toEqual([['m1', 'm2']])
  })

  it('answers no page for no message', () => {
    expect(messagePagesFor([], cards)).toEqual([])
  })

  it('flows columns by character budget and by count', () => {
    const columns = guestbookLayoutOf('columns')!
    expect(messagePagesFor(messages(500, 500, 500), columns)).toEqual([['m1', 'm2'], ['m3']])
    expect(messagePagesFor(messages(500, 400, 400), columns)).toEqual([['m1', 'm2', 'm3']])
    expect(messagePagesFor(messages(10, 10, 10, 10, 10, 10, 10, 10, 10), columns)).toEqual([
      ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8'].slice(0, COLUMNS_PER_PAGE),
      ['m9'],
    ])
    expect(COLUMNS_BUDGET).toBeGreaterThan(1000)
  })
})
