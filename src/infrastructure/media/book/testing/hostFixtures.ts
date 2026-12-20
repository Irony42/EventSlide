import type { BookRenderInput } from '../../../../application/ports/bookRenderer'
import { createDraft, factsOf, type BookDraft, type BookEdits } from '../../../../domain/book/bookDraft'
import { applyBookEdit, type BookEdit } from '../../../../domain/book/bookEditPlan'
import { hostTextsOf } from '../../../../domain/book/bookHostTexts'
import { resolveStyleDef } from '../../../../domain/book/bookStyleResolve'
import { COUNTS, OPTIONS } from '../../../../domain/book/testing/bookFixtures'
import { renderInputOf, type FixtureSetup } from './renderFixtures'

const SENTENCE = 'Une phrase assez longue pour remplir la place, avec ses virgules et ses accents : éàç. '

/** `length` characters of running French text. */
export const prose = (length: number): string => SENTENCE.repeat(Math.ceil(length / SENTENCE.length)).slice(0, length).trim()

/** What a host writes when she uses every text of the book, at lengths she may reach. */
export interface HostLengths {
  readonly dedication: number
  readonly signature: number
  readonly textTitle: number
  readonly text: number
  readonly endNote: number
  readonly back: number
  readonly thanksTitle: number
  readonly chapterTitle: number
  readonly chapterSubtitle: number
  readonly title: number
  readonly subtitle: number
}

export const MAXIMUM: HostLengths = {
  dedication: 400,
  signature: 60,
  textTitle: 60,
  text: 600,
  endNote: 300,
  back: 200,
  thanksTitle: 120,
  chapterTitle: 60,
  chapterSubtitle: 80,
  title: 80,
  subtitle: 80,
}

export const USUAL: HostLengths = {
  dedication: 200,
  signature: 20,
  textTitle: 30,
  text: 350,
  endNote: 150,
  back: 120,
  thanksTitle: 50,
  chapterTitle: 30,
  chapterSubtitle: 40,
  title: 30,
  subtitle: 40,
}

/**
 * The render input of a draft in which the host used everything: a dedication, a page of text, her own title,
 * thanks, end note, back and chapter texts, and a focal point on the first photograph. The pages are the draft's.
 */
export const hostInputOf = async (
  setup: FixtureSetup,
  lengths: HostLengths,
): Promise<{ input: BookRenderInput; edits: BookEdits; draft: BookDraft }> => {
  const base = await renderInputOf(setup)
  const options = { ...OPTIONS, ...setup.options }
  const photos = setup.photos
  const input = { photos, messages: setup.messages ?? [], counts: { ...COUNTS, messages: (setup.messages ?? []).length } }
  const facts = factsOf(input)
  let draft = createDraft(input, options, new Date(0))
  const steps: BookEdit[] = [
    { op: 'setDedication', value: { text: prose(lengths.dedication), signature: prose(lengths.signature) } },
    { op: 'addTextPage', chapter: draft.plan.chapters.length >= 2 ? 0 : null },
    { op: 'setText', key: 'thanksTitle', text: prose(lengths.thanksTitle) },
    { op: 'setText', key: 'endNote', text: prose(lengths.endNote) },
    { op: 'setText', key: 'back', text: prose(lengths.back) },
    { op: 'setChapterText', chapter: 0, field: 'title', text: prose(lengths.chapterTitle) },
    { op: 'setChapterText', chapter: 0, field: 'subtitle', text: prose(lengths.chapterSubtitle) },
    { op: 'setFocal', photoId: photos[0]!.id, focal: { x: 0.2, y: 0.3 } },
  ]
  for (const step of steps) {
    const done = applyBookEdit(draft, step, facts)
    if (!done.ok) throw new Error(`refused ${step.op}: ${done.error.code}`)
    draft = done.value.draft
  }
  const page = draft.edits.textPages[0]!
  const done = applyBookEdit(
    draft,
    { op: 'setTextPage', id: page.id, title: prose(lengths.textTitle), text: prose(lengths.text) },
    facts,
  )
  if (!done.ok) throw new Error('refused setTextPage')
  draft = done.value.draft
  return {
    draft,
    edits: draft.edits,
    input: {
      ...base,
      plan: draft.plan,
      style: resolveStyleDef(options.style, options),
      host: hostTextsOf(draft.edits),
      cover: { ...base.cover, title: prose(lengths.title), subtitle: prose(lengths.subtitle) },
    },
  }
}
