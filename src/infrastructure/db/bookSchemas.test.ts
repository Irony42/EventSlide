import { describe, expect, it } from 'vitest'
import { composeBook } from '../../domain/book/bookPlan'
import { OPTIONS, COUNTS, generateAlbum } from '../../domain/book/testing/bookFixtures'
import { bookOptionsSchema, bookPlanSchema } from './bookSchemas'

describe('bookOptionsSchema', () => {
  it('reads the options of a v2 book and nothing else', () => {
    expect(bookOptionsSchema.parse(OPTIONS)).toEqual(OPTIONS)
    expect(
      bookOptionsSchema.parse({ ...OPTIONS, selection: { kind: 'best', target: 200 } }),
    ).toMatchObject({ selection: { kind: 'best', target: 200 } })
  })

  it.each([
    ['a 3.14 layout', { layout: 'one' }],
    ['a target that is not one of the three', { selection: { kind: 'best', target: 61 } }],
    ['a selection with a stray key', { selection: { kind: 'all', target: 60 } }],
    ['an unknown style', { style: 'nuit' }],
    ['an empty zone', { timeZone: '' }],
    ['a zone of 65 characters', { timeZone: 'x'.repeat(65) }],
    ['an unknown key', { extra: 1 }],
  ])('refuses %s', (_name, extra) => {
    expect(bookOptionsSchema.safeParse({ ...OPTIONS, ...extra }).success).toBe(false)
  })

  it('refuses a v1 document, which the migration rewrites', () => {
    const {
      style: _s,
      selection: _l,
      includeGuestbook: _g,
      printVersion: _p,
      timeZone: _t,
      ...v1
    } = OPTIONS
    expect(bookOptionsSchema.safeParse({ ...v1, layout: 'four' }).success).toBe(false)
  })
})

describe('bookOptionsSchema, the design choices of spec 46', () => {
  const CHOSEN = {
    cover: 'masthead',
    opener: 'hour',
    endpapers: 'mosaic',
    guestbook: 'postcards',
    timeline: true,
    hourFooter: false,
    emptyCases: true,
  } as const

  it('reads a row written before them, and gives it none (an absent choice is the default)', () => {
    const read = bookOptionsSchema.parse(JSON.parse(JSON.stringify(OPTIONS)))

    expect(read).toEqual(OPTIONS)
    for (const key of Object.keys(CHOSEN)) expect(read).not.toHaveProperty(key)
  })

  it('reads every choice back as it was written', () => {
    const written = { ...OPTIONS, ...CHOSEN }

    expect(bookOptionsSchema.parse(JSON.parse(JSON.stringify(written)))).toEqual(written)
  })

  it.each([
    ['an unknown cover', { cover: 'gold' }],
    ['an unknown opener', { opener: 'hourglass' }],
    ['an endpapers value that is not one', { endpapers: 'marble' }],
    ['an unknown guest book object', { guestbook: 'scroll' }],
    ['a flag that is not a boolean', { timeline: 1 }],
    ['a flag spelled as a word', { emptyCases: 'yes' }],
  ])('refuses %s', (_name, extra) => {
    expect(bookOptionsSchema.safeParse({ ...OPTIONS, ...extra }).success).toBe(false)
  })
})

describe('bookPlanSchema, the numbers of spec 46', () => {
  const planOf = (): Record<string, unknown> => {
    const { photos, messages } = generateAlbum(9)
    return JSON.parse(
      JSON.stringify(composeBook({ photos, messages, counts: COUNTS }, OPTIONS)),
    ) as Record<string, unknown>
  }

  it('reads a plan stored before them, with empty tables', () => {
    const { photoNumbers: _p, selectionNumbers: _s, ...old } = planOf()

    expect(bookPlanSchema.parse(old)).toMatchObject({ photoNumbers: {}, selectionNumbers: {} })
  })

  it('reads a new plan with its numbers, whole', () => {
    const plan = planOf()

    const read = bookPlanSchema.parse(plan)

    expect(Object.keys(read.photoNumbers).length).toBeGreaterThan(0)
    expect(read.photoNumbers).toEqual(plan['photoNumbers'])
    expect(read.selectionNumbers).toEqual(plan['selectionNumbers'])
  })

  it.each([
    ['a number of zero', { p1: 0 }],
    ['a fractional number', { p1: 1.5 }],
    ['text instead of a number', { p1: 'one' }],
  ])('refuses %s in the numbers', (_name, numbers) => {
    expect(bookPlanSchema.safeParse({ ...planOf(), photoNumbers: numbers }).success).toBe(false)
    expect(bookPlanSchema.safeParse({ ...planOf(), selectionNumbers: numbers }).success).toBe(false)
  })
})

describe('bookPlanSchema', () => {
  it('reads back, whole, the plan composeBook makes (JSON in the middle)', () => {
    for (const seed of [3, 9, 21, 40]) {
      const { photos, messages } = generateAlbum(seed)
      const plan = composeBook(
        { photos, messages, counts: { ...COUNTS, messages: messages.length } },
        { ...OPTIONS, includeGuestbook: true, style: 'magazine' },
      )

      const read = bookPlanSchema.parse(JSON.parse(JSON.stringify(plan)))

      expect(read).toEqual(plan)
    }
  })

  it('refuses a key the plan does not have, at any depth', () => {
    const { photos, messages } = generateAlbum(9)
    const plan = JSON.parse(
      JSON.stringify(composeBook({ photos, messages, counts: COUNTS }, OPTIONS)),
    ) as Record<string, unknown>
    expect(bookPlanSchema.safeParse({ ...plan, caption: 'x' }).success).toBe(false)
    const pages = plan['pages'] as Record<string, unknown>[]
    expect(
      bookPlanSchema.safeParse({ ...plan, pages: [{ ...pages[0], text: 'Léa' }] }).success,
    ).toBe(false)
  })
})
