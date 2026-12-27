import { describe, expect, it } from 'vitest'
import { createDraft, factsOf } from '../../../../domain/book/bookDraft'
import { applyBookEdit, type BookEdit } from '../../../../domain/book/bookEditPlan'
import { hostTextsOf, printedChapterTextsOf } from '../../../../domain/book/bookHostTexts'
import { resolveStyleDef } from '../../../../domain/book/bookStyleResolve'
import { BOOK_STYLES } from '../../../../domain/book/bookOptionsV2'
import { COUNTS, OPTIONS } from '../../../../domain/book/testing/bookFixtures'
import { album, drawAll, renderInputOf } from '../testing/renderFixtures'

/** 14 photographs taken in one moment make one chapter; 40 spread over the evening make two. */
const BOOKS = [
  { count: 14, chapters: 1 },
  { count: 40, chapters: 2 },
] as const

describe.each(BOOK_STYLES)('%s: the chapter texts the host is offered', { timeout: 120_000 }, (style) => {
  it.each(BOOKS)('are those the PDF prints, with $chapters chapter(s)', async ({ count, chapters }) => {
    const photos = album(count)
    const setup = { photos, messages: [], options: { style }, captions: () => null, author: 'Léa' }
    const base = await renderInputOf(setup)
    const options = { ...OPTIONS, style }
    const album_ = { photos, messages: [], counts: { ...COUNTS, messages: 0 } }
    let draft = createDraft(album_, options, new Date(0))
    const steps: BookEdit[] = [
      { op: 'setChapterText', chapter: 0, field: 'title', text: 'Zqtitre' },
      { op: 'setChapterText', chapter: 0, field: 'subtitle', text: 'Zqsoustitre' },
    ]
    for (const step of steps) {
      const done = applyBookEdit(draft, step, factsOf(album_))
      if (!done.ok) throw new Error(done.error.code)
      draft = done.value.draft
    }
    expect(draft.plan.chapters).toHaveLength(chapters)
    const def = resolveStyleDef(style, options)
    const input = { ...base, plan: draft.plan, style: def, host: hostTextsOf(draft.edits) }
    const drawn = (await drawAll(input))
      .flatMap((page) => page.trace.map((trace) => trace.text.toLowerCase()))
      .join('\n')
    expect(printedChapterTextsOf(draft.plan, def)[0]).toEqual({
      title: drawn.includes('zqtitre'),
      subtitle: drawn.includes('zqsoustitre'),
    })
  })
})
