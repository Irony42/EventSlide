import { describe, expect, it } from 'vitest'
import { asMissionId, type MissionId } from '../shared/ids'
import { idOf, type BookDraft, type BookFacts } from './bookDraft'
import { applyBookEdit, type BookEdit } from './bookEditPlan'
import { hostTextsLosingLetters } from './bookHostLetters'
import { proofBook, type BookFits } from './bookProof'
import { findCase } from './testing/draftFixtures'

const calm: BookFits = { texts: {}, captions: {} }
const { draft, facts } = findCase((c) => c.draft.plan.chapters.length >= 2, 'classique', {
  selection: { kind: 'best', target: 60 },
})

const edited = (...edits: BookEdit[]): BookDraft =>
  edits.reduce((current, edit) => {
    const next = applyBookEdit(current, edit, facts)
    if (!next.ok) throw new Error(next.error.code)
    return next.value.draft
  }, draft)

const lost = (of: BookDraft, among: BookFacts = facts) =>
  proofBook(of, among, calm).check.filter((item) => item.kind === 'hostLettersDropped')
const textKeys = (of: BookDraft, among: BookFacts = facts) =>
  lost(of, among).map((item) => item.textKey)

const HAN = '\u5a5a\u793c'

describe('proofBook: a text the host wrote that loses letters in print is told, by name', () => {
  it('says nothing of a book whose texts all print', () => {
    expect(lost(draft)).toEqual([])
  })

  it.each(['title', 'subtitle', 'back', 'thanksTitle', 'endNote'] as const)(
    'names the %s the host wrote, lost whole or in part',
    (key) => {
      expect(textKeys(edited({ op: 'setText', key, text: HAN }))).toEqual([key])
      expect(textKeys(edited({ op: 'setText', key, text: `Marie ${HAN}` }))).toEqual([key])
    },
  )

  it('names the title and subtitle chosen with the book’s options, unless the draft wrote over them', () => {
    const chosen: BookDraft = {
      ...draft,
      options: { ...draft.options, title: HAN, subtitle: HAN },
    }
    expect(textKeys(chosen)).toEqual(['title', 'subtitle'])
    const over: BookDraft = {
      ...chosen,
      edits: { ...chosen.edits, texts: { title: 'Léa', subtitle: 'Juin' } },
    }
    expect(lost(over)).toEqual([])
  })

  it('names the dedication, its signature, an added page’s title and text', () => {
    const written = edited(
      { op: 'setDedication', value: { text: `Pour ${HAN}`, signature: HAN } },
      { op: 'addTextPage', chapter: null },
    )
    const id = written.edits.textPages[0]!.id
    const filled = applyBookEdit(written, { op: 'setTextPage', id, title: HAN, text: HAN }, facts)
    if (!filled.ok) throw new Error(filled.error.code)
    expect(textKeys(filled.value.draft)).toEqual([
      'dedication',
      'dedicationSignature',
      `textPageTitle:${id}`,
      `textPage:${id}`,
    ])
  })

  it('names a chapter’s title and subtitle', () => {
    const written = edited(
      { op: 'setChapterText', chapter: 1, field: 'title', text: HAN },
      { op: 'setChapterText', chapter: 1, field: 'subtitle', text: HAN },
    )
    expect(textKeys(written)).toEqual(['chapter:1:title', 'chapter:1:subtitle'])
  })

  it('is left as it is once acknowledged, and raised again when the text changes', () => {
    const written = edited({ op: 'setText', key: 'back', text: HAN })
    const [item] = lost(written)
    expect(lost({ ...written, acks: [item!.key] })).toEqual([])
    const rewritten: BookDraft = {
      ...written,
      acks: [item!.key],
      edits: { ...written.edits, texts: { back: `${HAN}!` } },
    }
    expect(lost(rewritten)).toHaveLength(1)
  })

  it('names the prompt of a mission the book shows, with the page', () => {
    const answer = draft.plan.pages.flatMap((page) => page.slots)[0]!.photoId
    const mission: MissionId = asMissionId('m1')
    const among: BookFacts = {
      ...facts,
      missions: new Map([
        [mission, { createdAt: new Date(0), answers: [answer], promptLosesLetters: true }],
      ]),
    }
    const [item] = lost(draft, among)
    expect(item).toMatchObject({ textKey: 'mission' })
    expect(item!.pageId).toBe(
      idOf(draft.plan.pages.find((page) => page.slots.some((s) => s.photoId === answer))!),
    )
  })

  it('names the programme’s moment that titles a chapter, and its place, unless the host wrote over them', () => {
    const programmed: BookDraft = {
      ...draft,
      plan: {
        ...draft.plan,
        chapters: draft.plan.chapters.map((chapter) =>
          chapter.index === 1 ? { ...chapter, programmeMomentId: 'aaaaaaaa' } : chapter,
        ),
      },
    }
    const among: BookFacts = {
      ...facts,
      momentsLosingLetters: new Map([['aaaaaaaa', { label: true, place: true }]]),
    }
    expect(textKeys(programmed, among)).toEqual(['programme:1:label', 'programme:1:place'])
    const over: BookDraft = {
      ...programmed,
      edits: { ...programmed.edits, chapters: { 1: { title: 'Le bal', subtitle: 'Minuit' } } },
    }
    expect(lost(over, among)).toEqual([])
  })
})

describe('hostTextsLosingLetters: a text the plan prints nowhere is not named', () => {
  const written: BookDraft = {
    ...draft,
    plan: { ...draft.plan, pages: [] },
    edits: {
      ...draft.edits,
      texts: { thanksTitle: HAN, endNote: HAN },
      chapters: { 0: { title: HAN, subtitle: HAN } },
    },
  }

  it('leaves out a chapter’s texts, the thanks title and the closing words with no place', () => {
    const nowhere = [{ title: false, subtitle: false }]
    expect(hostTextsLosingLetters(written, facts, nowhere)).toEqual([])
  })
})
