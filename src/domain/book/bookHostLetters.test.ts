import { describe, expect, it } from 'vitest'
import { asMissionId, type MissionId, type PhotoId } from '../shared/ids'
import type { BookDraft, BookFacts, BookCaptionEdit } from './bookDraft'
import { applyBookEdit, type BookEdit } from './bookEditPlan'
import { hostTextsLosingLetters } from './bookHostLetters'
import type { BookStyle } from './bookOptionsV2'
import { proofBook, type BookFits } from './bookProof'
import type { TemplateId } from './bookTemplates'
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

  it.each(['title', 'subtitle', 'thanksTitle', 'endNote'] as const)(
    'names the %s the host wrote, lost whole or in part',
    (key) => {
      expect(textKeys(edited({ op: 'setText', key, text: HAN }))).toEqual([key])
      expect(textKeys(edited({ op: 'setText', key, text: `Marie ${HAN}` }))).toEqual([key])
    },
  )

  it('names the back cover only when the printer version draws it', () => {
    const backed = edited({ op: 'setText', key: 'back', text: HAN })
    const printer = (printVersion: boolean): BookDraft => ({
      ...backed,
      options: { ...backed.options, printVersion },
    })
    expect(textKeys(printer(true))).toEqual(['back'])
    expect(lost(printer(false))).toEqual([])
  })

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
    const emptied: BookDraft = { ...chosen, edits: { ...chosen.edits, texts: { title: ' ' } } }
    expect(textKeys(emptied)).toContain('title')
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
    const written = edited({ op: 'setText', key: 'endNote', text: HAN })
    const [item] = lost(written)
    expect(lost({ ...written, acks: [item!.key] })).toEqual([])
    const rewritten: BookDraft = {
      ...written,
      acks: [item!.key],
      edits: { ...written.edits, texts: { endNote: `${HAN}!` } },
    }
    expect(lost(rewritten)).toHaveLength(1)
  })

  const mission: MissionId = asMissionId('m1')
  const [first, second] = draft.plan.pages.flatMap((page) => page.slots).map((s) => s.photoId) as [
    PhotoId,
    PhotoId,
  ]
  /** The facts with these photographs, uncaptioned, answering one mission whose prompt loses letters. */
  const answered = (...answers: PhotoId[]): BookFacts => ({
    ...facts,
    photos: new Map(
      [...facts.photos].map(([id, fact]) => [
        id,
        answers.includes(id) ? { ...fact, hasCaption: false } : fact,
      ]),
    ),
    missions: new Map([[mission, { createdAt: new Date(0), answers, promptLosesLetters: true }]]),
  })
  /** A book of the given pages, one photograph each: as far as the mission's point reads a plan. */
  const paged = (style: BookStyle, ...pages: (readonly [TemplateId, PhotoId])[]): BookDraft => ({
    ...draft,
    options: { ...draft.options, style, showCaptions: true },
    plan: {
      ...draft.plan,
      pages: pages.map(([template, photoId], i) => ({
        id: `m${i}`,
        template,
        slots: [{ photoId }],
      })),
    },
  })
  const missionPages = (of: BookDraft, among: BookFacts) =>
    hostTextsLosingLetters(of, among, [])
      .filter((item) => item.textKey === 'mission')
      .map((item) => item.pageId)

  it('names a mission’s prompt at the first page that writes it beside an answer', () => {
    const book = paged('classique', ['heroTwo', first], ['single', second])
    expect(missionPages(book, answered(first, second))).toEqual(['m1'])
  })

  it('says nothing of a mission whose answers are on pages that write no prompt', () => {
    expect(missionPages(paged('classique', ['heroTwo', first]), answered(first))).toEqual([])
    expect(missionPages(paged('planche', ['single', first]), answered(first))).toEqual([])
  })

  it('says nothing of a mission whose prompt prints in full', () => {
    const whole: BookFacts = {
      ...facts,
      missions: new Map([[mission, { createdAt: new Date(0), answers: [first] }]]),
    }
    expect(missionPages(paged('classique', ['single', first]), whole)).toEqual([])
  })

  it('counts Magazine’s pages of several, unless the photograph prints a caption there', () => {
    const book = paged('magazine', ['heroTwo', first])
    const bare = answered(first)
    expect(missionPages(book, bare)).toEqual(['m0'])

    const captioned: BookFacts = {
      ...bare,
      photos: new Map([...bare.photos, [first, { ...bare.photos.get(first)!, hasCaption: true }]]),
    }
    expect(missionPages(book, captioned)).toEqual([])
    const hiddenByOption = { ...book, options: { ...book.options, showCaptions: false } }
    expect(missionPages(hiddenByOption, captioned)).toEqual(['m0'])
    const captionedByHost = (caption: BookCaptionEdit): BookDraft => ({
      ...book,
      edits: { ...book.edits, captions: { [first]: caption } },
    })
    expect(missionPages(captionedByHost({ mode: 'own', text: 'Santé' }), bare)).toEqual([])
    expect(missionPages(captionedByHost({ mode: 'hidden' }), captioned)).toEqual(['m0'])
  })

  it('names a mission’s own page before any photograph’s', () => {
    const book = paged('classique', ['single', first])
    const opened: BookDraft = {
      ...book,
      plan: {
        ...book.plan,
        pages: [
          ...book.plan.pages,
          { id: 'open', template: 'missionOpen', missionId: mission, slots: [{ photoId: second }] },
        ],
      },
    }
    expect(missionPages(opened, answered(first, second))).toEqual(['open'])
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
