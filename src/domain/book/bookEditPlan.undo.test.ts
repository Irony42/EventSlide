import { describe, expect, it } from 'vitest'
import type { PhotoId } from '../shared/ids'
import type { PlanChapter } from './bookChapters'
import type { PlanPage } from './bookPlan'
import { idOf, type BookDraft, type BookFacts } from './bookDraft'
import { applyBookEdit, canonicalJson, repairDraft, type BookEdit } from './bookEditPlan'
import { BOOK_STYLES } from './bookOptionsV2'
import { seeded } from './testing/bookFixtures'
import { draftCase, findCase, withoutPhotos, type DraftCase } from './testing/draftFixtures'
import { randomEdit } from './testing/draftWalk'

/**
 * Undo and redo as the editor keeps them: two stacks, each step sent back as the server gave it. An older step names the pages
 * of its time, so a step back must give the book of before to the last page id, not only one that looks like it.
 */
class History {
  private readonly undos: BookEdit[] = []
  private readonly redos: BookEdit[] = []
  constructor(
    public draft: BookDraft,
    public facts: BookFacts,
  ) {}

  get undoable(): number {
    return this.undos.length
  }
  get redoable(): number {
    return this.redos.length
  }

  private send(edit: BookEdit, why: string): BookEdit {
    const result = applyBookEdit(this.draft, edit, this.facts)
    if (!result.ok) {
      throw new Error(`${why} refused: ${result.error.code} ${canonicalJson(result.error.details)}`)
    }
    this.draft = result.value.draft
    return result.value.inverse
  }
  /** `false`: the book does not take this gesture, nothing changed. */
  tries(edit: BookEdit): boolean {
    if (!applyBookEdit(this.draft, edit, this.facts).ok) return false
    this.does(edit)
    return true
  }
  does(edit: BookEdit): void {
    this.undos.push(this.send(edit, edit.op))
    this.redos.length = 0
  }
  undo(): void {
    this.redos.push(this.send(this.undos.pop()!, 'undo'))
  }
  redo(): void {
    this.undos.push(this.send(this.redos.pop()!, 'redo'))
  }
}

/** All of a draft that an undo gives back. `removedPhotos` and `acks` are sets: their order is not compared. */
const stateOf = ({ plan, edits, acks }: BookDraft): string =>
  canonicalJson({
    plan,
    edits: { ...edits, removedPhotos: [...edits.removedPhotos].sort() },
    acks: [...acks].sort(),
  })
const blanks = (draft: BookDraft): string[] =>
  draft.plan.pages.filter((page) => page.template === 'blank').map(idOf)
const DEDICATION: BookEdit = { op: 'setDedication', value: { text: 'Pour vous', signature: '' } }

/** The photographs of the chapter `index`, in the order of its pages. */
const photosOfChapter = (draft: BookDraft, index: number): PhotoId[] => {
  const from = draft.plan.pages.findIndex((page) => page.chapter === index)
  const rest = draft.plan.pages.slice(from)
  const to = rest.findIndex(
    (page) =>
      (page.chapter !== undefined && page.chapter !== index) ||
      ['favourites', 'messages', 'thanks'].includes(page.template),
  )
  return rest.slice(0, to).flatMap((page) => page.slots.map((slot) => slot.photoId))
}
/** Takes the photographs of a chapter out one by one, until the chapter goes. */
const emptyChapter = (history: History, index: number): void => {
  const count = history.draft.plan.chapters.length
  while (history.draft.plan.chapters.length === count) {
    history.does({ op: 'removePhoto', photoId: photosOfChapter(history.draft, index).at(-1)! })
  }
}

describe('undoing in order', () => {
  it('gives back the blank page a dedication moved, under the id the undo before it names', () => {
    // The shortest: a page goes and a blank takes its place, a dedication makes that blank useless, then both are undone.
    const deletes = (c: DraftCase): BookEdit | undefined =>
      c.draft.plan.pages
        .map((page): BookEdit => ({ op: 'deletePage', page: idOf(page) }))
        .find((edit) => {
          const gone = applyBookEdit(c.draft, edit, c.facts)
          if (!gone.ok) return false
          const made = blanks(gone.value.draft).filter((id) => !blanks(c.draft).includes(id))
          const dedicated = applyBookEdit(gone.value.draft, DEDICATION, c.facts)
          return dedicated.ok && made.some((id) => !blanks(dedicated.value.draft).includes(id))
        })
    const c = findCase((candidate) => deletes(candidate) !== undefined)
    const history = new History(c.draft, c.facts)
    history.does(deletes(c)!)
    const deleted = stateOf(history.draft)
    history.does(DEDICATION)

    history.undo()
    expect(stateOf(history.draft)).toBe(deleted)
    history.undo()
    expect(stateOf(history.draft)).toBe(stateOf(c.draft))
  })

  it('names the blanks in the undo of a dedication, not every page of the book after them', () => {
    const { draft, facts } = findCase((c) => blanks(c.draft).length >= 2)
    const done = applyBookEdit(draft, DEDICATION, facts)
    expect(done.ok && done.value.inverse).toEqual({
      op: 'setDedication',
      value: null,
      blanks: draft.plan.pages.flatMap((page, at, all) =>
        page.template === 'blank' ? [{ id: idOf(page), before: idOf(all[at + 1]!) }] : [],
      ),
    })
  })

  it.each([
    ['the id of a page that is there', (d: BookDraft) => [idOf(d.plan.pages[0]!)]],
    ['an id the draft never gave', (d: BookDraft) => [`p${d.pageSeq}`]],
    ['the same id twice', (d: BookDraft) => [`p${d.pageSeq - 1}`, `p${d.pageSeq - 1}`]],
  ])('gives a blank no other id than one of its own: %s', (_name, ids) => {
    const c = draftCase(11)
    // One id given out and on no page: the last one, so that only the rule in question can refuse.
    const draft = { ...c.draft, pageSeq: c.draft.pageSeq + 1 }
    const send = (named: readonly string[]) =>
      applyBookEdit(
        draft,
        { op: 'setDedication', value: null, blanks: named.map((id) => ({ id, before: 'p2' })) },
        c.facts,
      )
    expect(send([`p${draft.pageSeq - 1}`]).ok).toBe(true)
    const result = send(ids(draft))
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe('book.draftConflict')
  })

  it('leaves a point of the proof acknowledged when it was so before', () => {
    const { draft, facts } = draftCase(11)
    const history = new History(draft, facts)
    history.does({ op: 'ackProof', key: 'printPages:240' })
    history.does({ op: 'ackProof', key: 'printPages:240' })
    history.undo()
    expect(history.draft.acks).toEqual(['printPages:240'])
    history.undo()
    expect(history.draft.acks).toEqual([])
  })
})

describe('undoing after a guest took a photograph back', () => {
  /** The openings, in order, by the chapter they open. */
  const openings = (draft: BookDraft): number[] =>
    draft.plan.pages.flatMap((page) => page.chapter ?? [])

  /**
   * Books where a blank comes just before an opening on a double page: the undo of a change of that opening starts after
   * the blank, so it goes wherever the blank's id is.
   */
  const SEEDS = [69, 775, 1132, 1698, 1787, 1854]

  it('puts an opening back in its place, or refuses: never before another chapter', () => {
    const outcomes = SEEDS.map((seed) => {
      const { draft, facts } = draftCase(seed, 'souvenir')
      const { pages } = draft.plan
      const opening = pages.find(
        (page, at) =>
          page.template === 'wide' && page.chapter! > 0 && pages[at - 1]!.template === 'blank',
      )!
      const early = pages.find((page) => page.template === 'single' && page.chapter === undefined)!
      const history = new History(draft, facts)
      history.does({ op: 'setTemplate', page: idOf(opening), template: 'single' })
      history.does(DEDICATION)
      // One photograph fewer moves the blanks of the book.
      history.facts = withoutPhotos(facts, [early.slots[0]!.photoId])
      history.draft = repairDraft(history.draft, history.facts)

      history.undo()
      expect(history.draft.edits.dedication).toBeNull()
      let outcome = 'undone'
      try {
        history.undo()
      } catch (cause) {
        outcome = String(cause)
      }
      const order = openings(history.draft)
      expect(order, `seed ${seed}`).toEqual([...order].sort((a, b) => a - b))
      return outcome
    })
    expect(outcomes).toContain('undone')
    for (const outcome of outcomes) {
      expect(['undone', 'Error: undo refused: book.draftConflict {}']).toContain(outcome)
    }
  })
})

describe('redoing in order', () => {
  it('writes again on the page of text it puts back', () => {
    const { draft, facts } = draftCase(11)
    const history = new History(draft, facts)
    history.does({ op: 'addTextPage', chapter: null })
    const id = history.draft.edits.textPages[0]!.id
    history.does({ op: 'setTextPage', id, title: 'Merci', text: 'À tous' })
    const written = stateOf(history.draft)

    history.undo()
    history.undo()
    history.redo()
    history.redo()
    expect(stateOf(history.draft)).toBe(written)
  })
})

describe('a chapter that lost its last photograph', () => {
  it.each(BOOK_STYLES)('comes back with the undo, and goes again with the redo, in %s', (style) => {
    const c = findCase((x) => x.draft.plan.chapters.length >= 3, style)
    const history = new History(c.draft, c.facts)
    history.does({ op: 'setChapterText', chapter: 0, field: 'title', text: 'Le début' })
    emptyChapter(history, 0)
    const without = stateOf(history.draft)
    history.undo()
    expect(history.draft.plan.chapters).toHaveLength(c.draft.plan.chapters.length)
    history.redo()
    expect(stateOf(history.draft)).toBe(without)

    while (history.undoable > 0) history.undo()
    expect(stateOf(history.draft)).toBe(stateOf(c.draft))
  })

  it('comes back when it was the last of the book', () => {
    const c = findCase((x) => x.draft.plan.chapters.length === 2)
    const history = new History(c.draft, c.facts)
    emptyChapter(history, 1)
    emptyChapter(history, 0)
    expect(history.draft.plan.chapters).toEqual([])
    const empty = stateOf(history.draft)

    history.undo()
    expect(history.draft.plan.chapters).toHaveLength(1)
    history.redo()
    expect(stateOf(history.draft)).toBe(empty)
  })
})

describe('restore: the chapters it carries', () => {
  const c = findCase((x) => x.draft.plan.chapters.length >= 3)
  const { chapters } = c.draft.plan
  const restore = (carried: readonly PlanChapter[] | undefined, over = {}): BookEdit => ({
    op: 'restore',
    after: null,
    replace: [],
    pages: [],
    edits: {},
    ...(carried === undefined ? {} : { chapters: carried }),
    removed: { added: [], dropped: [] },
    ...over,
  })
  const after = (edit: BookEdit): readonly PlanChapter[] => {
    const result = applyBookEdit(c.draft, edit, c.facts)
    if (!result.ok) throw new Error(result.error.code)
    return result.value.draft.plan.chapters
  }
  const codeOf = (edit: BookEdit): string | undefined => {
    const result = applyBookEdit(c.draft, edit, c.facts)
    return result.ok ? undefined : result.error.code
  }
  const renamed = chapters.map((chapter) => ({
    ...chapter,
    title: { ...chapter.title, continued: !chapter.title.continued },
  }))

  it('takes them when they are the ones the openings name', () => {
    expect(after(restore(renamed))).toEqual(renamed)
  })

  it.each([
    ['without the first', renamed.slice(1)],
    ['without the last', renamed.slice(0, -1)],
    ['one too many', [...renamed, { ...renamed[0]!, index: renamed.length }]],
    ['in another order', [...renamed].reverse()],
    ['twice the same', renamed.map((chapter) => ({ ...chapter, index: 0 }))],
  ])('keeps the ones of the draft when they are %s', (_name, carried) => {
    expect(after(restore(carried))).toEqual(chapters)
  })

  it.each([
    ['skip a chapter', 1],
    ['lose the last one', chapters.length - 1],
  ])('answers a conflict when the openings %s and the chapters do not say so', (_name, gone) => {
    const openings = c.draft.plan.pages.filter((page) => page.chapter === gone)
    const at = c.draft.plan.pages.indexOf(openings[0]!)
    const place = { after: idOf(c.draft.plan.pages[at - 1]!), replace: openings.map(idOf) }
    expect(codeOf(restore(undefined, place))).toBe('book.draftConflict')
  })

  it('gives a book with no opening one chapter at most', () => {
    const plain = findCase((x) => x.draft.plan.chapters.length === 1)
    const own = plain.draft.plan.chapters
    const carried = [own[0]!, { ...own[0]!, index: 1 }]
    const result = applyBookEdit(plain.draft, restore(carried), plain.facts)
    expect(result.ok && result.value.draft.plan.chapters).toEqual(own)
  })

  it('answers a conflict, not a book with a nameless opening, when the chapter is not there to come back', () => {
    const opening = c.draft.plan.pages.find((page) => page.chapter === chapters.length - 1)!
    const edit = restore(undefined, {
      after: idOf(c.draft.plan.pages[c.draft.plan.pages.indexOf(opening) - 1]!),
      replace: [idOf(opening)],
      pages: [{ ...opening, chapter: chapters.length }],
    })
    expect(codeOf(edit)).toBe('book.draftConflict')
  })

  it('answers a conflict when a chapter keeps the page of its title and loses its photograph', () => {
    const [title, lead] = c.draft.plan.pages.filter((page) => page.chapter === chapters.length - 1)
    const edit = restore(renamed.slice(0, -1), { after: idOf(title!), replace: [idOf(lead!)] })
    expect(codeOf(edit)).toBe('book.draftConflict')
  })

  it('does not name a chapter after another when a guest emptied one since', () => {
    // The host takes one photograph of the last chapter; a guest's deletions then take the first chapter away.
    const history = new History(c.draft, c.facts)
    const last = photosOfChapter(c.draft, chapters.length - 1)
    history.does({ op: 'removePhoto', photoId: last.at(-1)! })
    history.facts = withoutPhotos(c.facts, photosOfChapter(history.draft, 0))
    history.draft = repairDraft(history.draft, history.facts)
    const titles = history.draft.plan.chapters.map((chapter) => chapter.title)
    expect(titles).toEqual(chapters.slice(1).map((chapter) => chapter.title))

    history.undo()
    expect(history.draft.plan.chapters.map((chapter) => chapter.title)).toEqual(titles)
  })
})

describe('undoing on an opening after a guest emptied a chapter before it', () => {
  /** The pages that open the chapters, each with its number. */
  const openings = (draft: BookDraft): string[] =>
    draft.plan.pages.flatMap((page) =>
      page.chapter === undefined ? [] : [`${page.chapter} ${idOf(page)}`],
    )

  it.each([
    [
      'the photograph',
      (lead: PlanPage): BookEdit => ({
        op: 'removePhoto',
        photoId: lead.slots[0]!.photoId,
      }),
    ],
    [
      'the template',
      (lead: PlanPage): BookEdit => ({
        op: 'setTemplate',
        page: idOf(lead),
        template: lead.template === 'full' ? 'single' : 'full',
      }),
    ],
  ])('is a conflict, not a chapter cut in two: %s', (_name, gesture) => {
    let tried = 0
    for (let seed = 1; seed <= 60; seed += 1) {
      const c = draftCase(seed, BOOK_STYLES[seed % BOOK_STYLES.length]!)
      for (let chapter = 1; chapter < c.draft.plan.chapters.length; chapter += 1) {
        const [title, lead] = c.draft.plan.pages.filter((page) => page.chapter === chapter)
        if (title === undefined || lead === undefined) continue
        const done = applyBookEdit(c.draft, gesture(lead), c.facts)
        if (!done.ok) continue
        const facts = withoutPhotos(c.facts, photosOfChapter(done.value.draft, 0))
        const draft = repairDraft(done.value.draft, facts)
        const undone = applyBookEdit(draft, done.value.inverse, facts)
        tried += 1
        if (undone.ok) expect(openings(undone.value.draft)).toEqual(openings(draft))
        else expect(undone.error.code).toBe('book.draftConflict')
      }
    }
    expect(tried).toBeGreaterThan(10)
  })
})

describe('properties: the stacks of undo and redo, in any style', () => {
  it.each(BOOK_STYLES)('lead back and forth through the same books in %s', (style) => {
    for (const seed of [201, 202, 203, 204]) {
      const { draft, facts } = draftCase(seed, style)
      const random = seeded(seed)
      const history = new History(draft, facts)
      // `books[n]`: the book after n gestures. Going back and forth must meet the very same ones.
      const books = [stateOf(draft)]
      const expectSameBook = (what: string): void =>
        expect(stateOf(history.draft), `${what}, seed ${seed}`).toBe(books[history.undoable])
      for (let step = 0; step < 60; step += 1) {
        const dice = random()
        if (dice < 0.3 && history.undoable > 0) {
          history.undo()
          expectSameBook(`undo at ${step}`)
        } else if (dice < 0.55 && history.redoable > 0) {
          history.redo()
          expectSameBook(`redo at ${step}`)
        } else if (history.tries(randomEdit(history.draft, facts, random))) {
          books.length = history.undoable
          books.push(stateOf(history.draft))
        }
      }
      while (history.redoable > 0) history.redo()
      expectSameBook('all redone')
      while (history.undoable > 0) {
        history.undo()
        expectSameBook('unwinding')
      }
      while (history.redoable > 0) {
        history.redo()
        expectSameBook('rewinding')
      }
    }
  })
})

describe('undoing the words of a chapter after a guest emptied another', () => {
  const c = findCase((x) => x.draft.plan.chapters.length >= 4)
  const title = (chapter: number, text: string): BookEdit => ({
    op: 'setChapterText',
    chapter,
    field: 'title',
    text,
  })
  /** The host's title of each chapter, by the page that opens it: what a reader of the book sees. */
  const titles = (draft: BookDraft): Record<string, string> =>
    Object.fromEntries(
      draft.plan.chapters.flatMap(({ index }) => {
        const text = draft.edits.chapters[index]?.title
        return text === undefined ? [] : [[openingOf(draft, index), text]]
      }),
    )
  const openingOf = (draft: BookDraft, index: number): string =>
    idOf(draft.plan.pages.find((page) => page.chapter === index)!)
  /** The page that opens the chapter each page of text ends, by its title. */
  const chapterOfText = (draft: BookDraft): Record<string, string | null> =>
    Object.fromEntries(
      draft.edits.textPages.map((entry) => [
        entry.title,
        entry.chapter === null ? null : openingOf(draft, entry.chapter),
      ]),
    )
  const guestEmpties = (history: History, index: number): void => {
    history.facts = withoutPhotos(history.facts, photosOfChapter(history.draft, index))
    history.draft = repairDraft(history.draft, history.facts)
  }
  const [, first, second, third] = c.draft.plan.chapters.map(({ index }) =>
    openingOf(c.draft, index),
  ) as [string, string, string, string]

  it('takes back the title of its own chapter, not of the one that has its number now', () => {
    const history = new History(c.draft, c.facts)
    history.does(title(2, 'Le bal'))
    history.does(title(1, 'Le dîner'))
    guestEmpties(history, 0)
    expect(titles(history.draft)).toEqual({ [first]: 'Le dîner', [second]: 'Le bal' })

    history.undo()
    expect(titles(history.draft)).toEqual({ [second]: 'Le bal' })
    history.redo()
    expect(titles(history.draft)).toEqual({ [first]: 'Le dîner', [second]: 'Le bal' })
    history.undo()
    history.undo()
    expect(titles(history.draft)).toEqual({})
  })

  it('refuses when the chapter itself went, and leaves the others alone', () => {
    const history = new History(c.draft, c.facts)
    history.does(title(1, 'Le bal'))
    history.does(title(0, 'Le dîner'))
    guestEmpties(history, 0)
    expect(() => history.undo()).toThrow('book.editInvalid {"reason":"chapter"}')
    expect(titles(history.draft)).toEqual({ [first]: 'Le bal' })
  })

  it('puts a page of text back at the end of its own chapter', () => {
    const history = new History(c.draft, c.facts)
    for (const [chapter, name] of [
      [0, 'gone'],
      [1, 'one'],
      [2, 'two'],
    ] as const) {
      history.does({ op: 'addTextPage', chapter })
      const { id } = history.draft.edits.textPages.find((entry) => entry.title === '')!
      history.does({ op: 'setTextPage', id, title: name, text: '' })
    }
    const last = history.draft.edits.textPages.find((entry) => entry.title === 'two')!
    history.does({ op: 'deletePage', page: last.id })
    guestEmpties(history, 0)

    history.undo()
    expect(chapterOfText(history.draft)).toEqual({ gone: null, one: first, two: second })
  })

  it('refuses to bring a chapter back with the titles of then, and leaves them all alone', () => {
    // The host empties the chapter 2 and undoes it; the redo comes once a guest emptied the chapter 0.
    const history = new History(c.draft, c.facts)
    history.does(title(1, 'Le dîner'))
    history.does(title(3, 'La nuit'))
    emptyChapter(history, 2)
    history.undo()
    guestEmpties(history, 0)

    expect(() => history.redo()).toThrow('book.draftConflict')
    expect(titles(history.draft)).toEqual({ [first]: 'Le dîner', [third]: 'La nuit' })
  })

  it('keeps the title of a book of one chapter, which no page opens', () => {
    const plain = findCase((x) => x.draft.plan.chapters.length === 1)
    const history = new History(plain.draft, plain.facts)
    history.does(title(0, 'La fête'))
    history.does({ op: 'addTextPage', chapter: null })
    history.undo()
    expect(history.draft.edits.chapters).toEqual({ 0: { title: 'La fête' } })
    history.undo()
    expect(history.draft.edits.chapters).toEqual({})
  })
})
