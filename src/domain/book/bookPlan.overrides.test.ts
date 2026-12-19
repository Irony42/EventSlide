import { describe, expect, it } from 'vitest'
import { composeBook } from './bookPlan'
import { COUNTS, OPTIONS, guest, makeMessage, makePhoto } from './testing/bookFixtures'

const photos = Array.from({ length: 8 }, (_, i) => makePhoto({ minute: i, guestId: guest(i + 1) }))
const input = { photos, messages: [], counts: COUNTS }
const withBook = { ...OPTIONS, includeGuestbook: true }

const placed = (plan: ReturnType<typeof composeBook>): string[] =>
  plan.pages.flatMap((page) => page.slots.map((slot) => slot.photoId as string))

describe('composeBook: overrides (spec 47, 4.6)', () => {
  it('is the same plan with no third argument and with an empty one', () => {
    expect(composeBook(input, OPTIONS, {})).toEqual(composeBook(input, OPTIONS))
    expect(
      composeBook(input, OPTIONS, { excludePhotos: [], excludeMessages: [], quote: null }),
    ).toEqual(composeBook(input, OPTIONS))
  })

  it('never selects a photograph the host took out', () => {
    const out = photos[3]!.id
    const plan = composeBook(input, OPTIONS, { excludePhotos: [out] })
    expect(placed(plan)).not.toContain(out)
    expect(plan.selectedCount).toBe(7)
  })

  it('leaves an unticked message out of the guest book and out of the quote', () => {
    const long = makeMessage({ n: 1, length: 200, minute: 1 })
    const other = makeMessage({ n: 2, length: 100, minute: 2 })
    const plan = composeBook({ ...input, messages: [long, other] }, withBook, {
      excludeMessages: [long.id],
    })
    const ids = plan.pages.flatMap((page) => page.messageIds ?? [])
    expect(ids).not.toContain(long.id)
    expect(plan.includedMessages).toBe(1)
  })

  it('quotes the imposed message instead of the longest one, when a quote is needed', () => {
    const three = [
      ...Array.from({ length: 12 }, (_, i) => makePhoto({ minute: i, guestId: guest(i + 1) })),
      ...Array.from({ length: 9 }, (_, i) => makePhoto({ minute: 100 + i, guestId: guest(i + 1) })),
    ]
    const longest = makeMessage({ n: 1, length: 250, minute: 1 })
    const chosen = makeMessage({ n: 2, length: 60, minute: 2 })
    const base = { photos: three, messages: [longest, chosen], counts: COUNTS }
    const auto = composeBook(base, withBook)
    const forced = composeBook(base, withBook, { quote: chosen.id })
    const quoteOf = (plan: typeof auto) =>
      plan.pages.find((page) => page.template === 'quote')?.messageIds
    expect(quoteOf(auto)).toEqual([longest.id])
    expect(quoteOf(forced)).toEqual([chosen.id])
  })

  it('keeps an imposed quote that fell past the ceiling of 60 messages', () => {
    const many = Array.from({ length: 61 }, (_, i) =>
      makeMessage({ n: i + 1, minute: i, length: 100 }),
    )
    const last = many[60]!
    const plan = composeBook({ ...input, messages: many }, withBook, { quote: last.id })
    expect(plan.includedMessages).toBe(61)
    expect(composeBook({ ...input, messages: many }, withBook).includedMessages).toBe(60)
  })

  it('ignores an imposed quote that is not a message of the album, or is unticked', () => {
    const one = makeMessage({ n: 1, length: 100, minute: 1 })
    const plan = composeBook({ ...input, messages: [one] }, withBook, {
      quote: one.id,
      excludeMessages: [one.id],
    })
    expect(plan.includedMessages).toBe(0)
  })
})

describe('composeBook: programme (spec 47, PR 6)', () => {
  const many = Array.from({ length: 30 }, (_, i) =>
    makePhoto({ minute: i < 15 ? i : 200 + i, guestId: guest(i + 1) }),
  )
  const base = { photos: many, messages: [], counts: COUNTS }

  it('is the same plan with no programme, with an empty one, and when no moment is near', () => {
    const plain = composeBook(base, OPTIONS)
    expect(composeBook({ ...base, programme: [] }, OPTIONS)).toEqual(plain)
    const far = [{ id: 'aaaaaaaa', atMs: many[0]!.createdAt.getTime() + 12 * 3_600_000 }]
    expect(composeBook({ ...base, programme: far }, OPTIONS)).toEqual(plain)
    expect(plain.chapters.every((chapter) => !('programmeMomentId' in chapter))).toBe(true)
  })

  it('marks the chapter that starts within 30 minutes of a moment, and only that', () => {
    const plain = composeBook(base, OPTIONS)
    expect(plain.chapters).toHaveLength(2)
    const second = plain.chapters[1]!.startMs
    const plan = composeBook(
      { ...base, programme: [{ id: 'aaaaaaaa', atMs: second - 20 * 60_000 }] },
      OPTIONS,
    )
    expect(plan.chapters.map((chapter) => chapter.programmeMomentId)).toEqual([
      undefined,
      'aaaaaaaa',
    ])
    // Nothing else of the plan moves.
    expect({ ...plan, chapters: [] }).toEqual({ ...plain, chapters: [] })
  })
})
