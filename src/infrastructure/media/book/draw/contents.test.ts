import { describe, expect, it } from 'vitest'
import { BOOK_EDIT_LIMITS, createDraft, factsOf } from '../../../../domain/book/bookDraft'
import { applyBookEdit } from '../../../../domain/book/bookEditPlan'
import { contentsEntries } from '../../../../domain/book/bookContents'
import { hostTextsOf } from '../../../../domain/book/bookHostTexts'
import { BOOK_STYLES, type BookStyle } from '../../../../domain/book/bookOptionsV2'
import { BOOK_STYLE_DEFS } from '../../../../domain/book/bookStyles'
import { COUNTS, OPTIONS, makePhoto } from '../../../../domain/book/testing/bookFixtures'
import type { BookRenderInput } from '../../../../application/ports/bookRenderer'
import { drawAll, renderInputOf } from '../testing/renderFixtures'
import { prose } from '../testing/hostFixtures'
import { TRIM_PT, type TextTrace } from './context'

/** Spec 47: a long chapter title wraps, and the contents page never writes an entry over the next one. */

/** Eight chapters (hours apart, eight photographs each), each titled by the host at the limit of 80 characters. */
const inputOf = async (style: BookStyle, titleLength: number): Promise<BookRenderInput> => {
  const photos = Array.from({ length: 64 }, (_, i) => makePhoto({ minute: Math.floor(i / 8) * 600 + (i % 8), width: 1200, height: 1600 }))
  const setup = { photos, options: { style, includeGuestbook: true }, author: 'Léa' }
  const base = await renderInputOf(setup)
  const options = { ...OPTIONS, ...setup.options }
  const input = { photos, messages: [], counts: { ...COUNTS, messages: 0 } }
  const facts = factsOf(input)
  let draft = createDraft(input, options, new Date(0))
  for (const chapter of draft.plan.chapters) {
    const done = applyBookEdit(draft, { op: 'setChapterText', chapter: chapter.index, field: 'title', text: prose(titleLength).toUpperCase() }, facts)
    if (!done.ok) throw new Error(done.error.code)
    draft = done.value.draft
  }
  return { ...base, plan: draft.plan, style: BOOK_STYLE_DEFS[options.style], host: hostTextsOf(draft.edits) }
}

const intersects = (a: TextTrace, b: TextTrace): boolean =>
  a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01

describe.each(BOOK_STYLES)('%s: the contents page', { timeout: 60_000 }, (style) => {
  it('advances each entry by its real height: no two entries overlap, with the longest title (60 characters, capitals) on every chapter', async () => {
    const input = await inputOf(style, BOOK_EDIT_LIMITS.chapterTitle)
    expect(input.plan.chapters.length).toBeGreaterThanOrEqual(6)
    const labels = contentsEntries(input.plan, input.language, input.host).map((entry) => entry.label)
    const pages = await drawAll(input)
    const page = pages.find((p) => p.name.includes('contents'))!
    expect(page, 'a contents page').toBeDefined()
    const entries = labels.map((label) => page.trace.find((t) => t.text === label)!)
    expect(entries.every((entry) => entry !== undefined)).toBe(true)
    // The long titles either wrapped or made the whole list shrink: the test must have something to prove.
    expect(entries.some((entry) => entry.h > entry.size * 1.9 || entry.size < 12)).toBe(true)
    for (let i = 0; i < entries.length; i += 1) {
      for (let j = i + 1; j < entries.length; j += 1) expect(intersects(entries[i]!, entries[j]!), `${labels[i]} / ${labels[j]}`).toBe(false)
      expect(entries[i]!.y + entries[i]!.h, labels[i]).toBeLessThanOrEqual(TRIM_PT)
    }
    // Every number is drawn beside the entry it belongs to, never over another.
    const numbers = page.trace.filter((t) => /^\d+$/.test(t.text))
    for (let i = 0; i < numbers.length; i += 1) for (let j = i + 1; j < numbers.length; j += 1) expect(intersects(numbers[i]!, numbers[j]!)).toBe(false)
  })

  it('refuses, in strict mode, a list that cannot fit even at its floor, instead of drawing over', async () => {
    const input = await inputOf(style, BOOK_EDIT_LIMITS.chapterTitle)
    const crowded = { ...input, plan: { ...input.plan, chapters: input.plan.chapters.map((c) => ({ ...c })) } }
    const labels = contentsEntries(crowded.plan, crowded.language, crowded.host).length
    expect(labels).toBeGreaterThan(5)
    // 8 chapters at the limit fit; a host list of 40 lines (as a stand-in) does not.
    const many = { ...crowded, host: { ...crowded.host!, chapters: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [i, { title: 'W'.repeat(60) }])) } }
    const pages = { ...many, plan: { ...many.plan, chapters: Array.from({ length: 40 }, (_, i) => ({ ...many.plan.chapters[i % many.plan.chapters.length]!, index: i })) } }
    await expect(drawAll(pages, { strict: true })).rejects.toThrow(/does not fit its box/)
  })

  it('keeps one line, at the usual size and spacing, for the titles that fit', async () => {
    const input = await inputOf(style, 12)
    const page = (await drawAll(input)).find((p) => p.name.includes('contents'))!
    const labels = contentsEntries(input.plan, input.language, input.host).map((entry) => entry.label)
    const heights = labels.map((label) => page.trace.find((t) => t.text === label)!.h)
    expect(new Set(heights.map((h) => h.toFixed(2))).size).toBe(1)
  })
})
