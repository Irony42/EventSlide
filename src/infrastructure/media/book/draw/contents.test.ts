import { describe, expect, it } from 'vitest'
import { BOOK_EDIT_LIMITS, createDraft, factsOf } from '../../../../domain/book/bookDraft'
import { bookDayOf, DAY_FROM_PHOTOS } from '../../../../domain/book/bookDay'
import { applyBookEdit } from '../../../../domain/book/bookEditPlan'
import { hostTextsOf } from '../../../../domain/book/bookHostTexts'
import { BOOK_STYLES, type BookStyle } from '../../../../domain/book/bookOptionsV2'
import { BOOK_STYLE_DEFS } from '../../../../domain/book/bookStyles'
import { COUNTS, OPTIONS, makePhoto } from '../../../../domain/book/testing/bookFixtures'
import type { BookRenderInput } from '../../../../application/ports/bookRenderer'
import { createPdfkitTextMeasurer } from '../bookTextMeasurer'
import { drawAll, renderInputOf } from '../testing/renderFixtures'
import { prose } from '../testing/hostFixtures'
import { TRIM_PT, type TextTrace } from './context'

/** Spec 47 and spec 53, P10: the two pages of the day never write one text over another, however long the chapter names. */

/** `chapters` chapters hours apart, `each` photographs each, every one titled by the host at the limit. */
const inputOf = async (
  style: BookStyle,
  titleLength: number,
  chapters = 8,
  each = 8,
): Promise<BookRenderInput> => {
  const photos = Array.from({ length: chapters * each }, (_, i) =>
    makePhoto({
      minute: Math.floor(i / each) * 150 + (i % each),
      width: 1600,
      height: 1600,
    }),
  )
  const setup = { photos, options: { style, includeGuestbook: true }, author: 'Léa' }
  const base = await renderInputOf(setup)
  const options = { ...OPTIONS, ...setup.options }
  const input = { photos, messages: [], counts: { ...COUNTS, messages: 0 } }
  const facts = factsOf(input)
  let draft = createDraft(input, options, new Date(0))
  for (const chapter of draft.plan.chapters) {
    const done = applyBookEdit(
      draft,
      {
        op: 'setChapterText',
        chapter: chapter.index,
        field: 'title',
        text: prose(titleLength).toUpperCase(),
      },
      facts,
    )
    if (!done.ok) throw new Error(done.error.code)
    draft = done.value.draft
  }
  return {
    ...base,
    plan: draft.plan,
    style: BOOK_STYLE_DEFS[options.style],
    host: hostTextsOf(draft.edits),
  }
}

const intersects = (a: TextTrace, b: TextTrace): boolean =>
  a.x < b.x + b.w - 0.01 &&
  b.x < a.x + a.w - 0.01 &&
  a.y < b.y + b.h - 0.01 &&
  b.y < a.y + a.h - 0.01

const dayPages = async (input: BookRenderInput, strict = false) =>
  drawAll(input, {
    strict,
    only: (page) => page.template === 'contents' || page.template === 'stats',
  })

const expectApart = (trace: readonly TextTrace[]): void => {
  for (let i = 0; i < trace.length; i += 1) {
    const a = trace[i]!
    expect(a.y + a.h, a.text).toBeLessThanOrEqual(TRIM_PT)
    for (let j = i + 1; j < trace.length; j += 1)
      expect(intersects(a, trace[j]!), `${a.text} / ${trace[j]!.text}`).toBe(false)
  }
}

describe.each(BOOK_STYLES)('%s: the pages of the day', { timeout: 60_000 }, (style) => {
  it('sets eight chapter names at the limit on the timeline, none over another', async () => {
    const input = await inputOf(style, BOOK_EDIT_LIMITS.chapterTitle)
    expect(input.plan.selectedCount).toBeGreaterThanOrEqual(DAY_FROM_PHOTOS)
    for (const page of await dayPages(input, true)) expectApart(page.trace)
  })

  it('breaks no word of the eight names under the timeline', async () => {
    const titles = [
      'Standesamtliche Trauung',
      'Sektempfang im Garten',
      'Verabschiedung',
      'Mitternachtsimbiss',
      'Rafraîchissements',
      'Hochzeitstorte',
      'Überraschungsgäste',
      'Tanz',
    ]
    const base = await inputOf(style, 12)
    const host = {
      ...base.host!,
      chapters: Object.fromEntries(titles.map((title, i) => [i, { title }])),
    }
    const measurer = createPdfkitTextMeasurer()
    for (const page of await dayPages({ ...base, host }, true)) {
      for (const line of page.trace) {
        for (const word of line.text.split(/[ -]+/)) {
          if (word.length < 6) continue
          const width = measurer.measure({
            style,
            role: titles.some((t) => line.text.toLowerCase() === t.toLowerCase()) ? 'title' : 'body',
            text: word,
            width: line.w,
            height: Number.MAX_SAFE_INTEGER,
            size: line.size,
            floor: line.size,
            noBreak: true,
          })
          expect(width.fit, `${word} in ${line.text}`).not.toBe('overflow')
        }
      }
    }
  })

  it('sets six of them in the list of a small book, none over another', async () => {
    const input = await inputOf(style, BOOK_EDIT_LIMITS.chapterTitle, 6, 6)
    expect(input.plan.selectedCount).toBeLessThan(DAY_FROM_PHOTOS)
    for (const page of await dayPages(input, true)) expectApart(page.trace)
  })

  it('refuses, in strict mode, a list that cannot fit even at its floor, instead of drawing over', async () => {
    const input = await inputOf(style, BOOK_EDIT_LIMITS.chapterTitle, 6, 6)
    const chapters = Array.from({ length: 40 }, (_, i) => ({
      ...input.plan.chapters[i % input.plan.chapters.length]!,
      index: i,
    }))
    const host = {
      ...input.host!,
      chapters: Object.fromEntries(chapters.map((_, i) => [i, { title: 'W'.repeat(60) }])),
    }
    await expect(
      dayPages({ ...input, plan: { ...input.plan, chapters }, host }, true),
    ).rejects.toThrow(/does not fit its box/)
  })

  it('draws one thumbnail per photograph the domain chose, and nothing on the figures page of La Magazine but its photograph', async () => {
    const input = await inputOf(style, 12)
    const day = bookDayOf({
      ...input,
      moments: input.moments!,
      coverId: input.cover.photoId,
      lineSize: ({ size }) => size,
    })!
    const [contents, stats] = await dayPages(input)
    expect(contents!.ornaments.filter((o) => o.kind === 'dayTile')).toHaveLength(
      day.contents.tiles.length,
    )
    if (style === 'magazine') {
      expect(day.stats!.photo).not.toBeNull()
      expect(stats!.trace).toEqual([])
    } else {
      expect(stats!.ornaments.filter((o) => o.kind === 'dayTile')).toHaveLength(
        day.stats!.tiles.length,
      )
      expect(day.contents.tiles.length + day.stats!.tiles.length).toBeGreaterThan(30)
    }
  })
})
