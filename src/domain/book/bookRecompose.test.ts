import { describe, expect, it } from 'vitest'
import { idOf } from './bookDraft'
import { applyBookEdit, draftViolations, type BookEdit } from './bookEditPlan'
import type { BookStyle } from './bookOptionsV2'
import { recompose } from './bookRecompose'
import { findCase } from './testing/draftFixtures'

const base = findCase((c) => c.draft.plan.chapters.length >= 3 && c.facts.messages.size > 8)
const { draft, input, facts } = base

const must = (d: typeof draft, edit: BookEdit) => {
  const result = applyBookEdit(d, edit, facts)
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.value.draft
}

/** A draft carrying one of every kind of work of the host. */
const worked = (() => {
  let d = draft
  const page = d.plan.pages.find((p) => p.template === 'twoStack' || p.template === 'twoSide')!
  const photo = page.slots[0]!.photoId
  d = must(d, { op: 'setText', key: 'title', text: 'Nos 30 ans' })
  d = must(d, { op: 'setDedication', value: { text: 'Pour vous', signature: 'Léa' } })
  d = must(d, { op: 'setCaption', photoId: photo, caption: { mode: 'own', text: 'Ma légende' } })
  d = must(d, { op: 'setFocal', photoId: photo, focal: { x: 0.3, y: 0.7 } })
  d = must(d, { op: 'setCover', photoId: photo })
  d = must(d, { op: 'setChapterText', chapter: 0, field: 'title', text: 'Le début' })
  d = must(d, { op: 'setChapterText', chapter: 2, field: 'title', text: 'La fin' })
  const other = page.slots[1]!.photoId
  d = must(d, { op: 'removePhoto', photoId: other })
  return { draft: d, photo, removed: other }
})()

describe('recompose: the settings change (4.6)', () => {
  it('keeps the plan when only the language, the names or the printing change', () => {
    const next = {
      ...worked.draft.options,
      language: 'en' as const,
      showAuthors: false,
      printVersion: true,
    }
    const { draft: after, report } = recompose(worked.draft, next, input)
    expect(report).toEqual({ lostChapterTitles: [], rearrangedPages: 0, planKept: true })
    expect(after.plan).toBe(worked.draft.plan)
    expect(after.options).toEqual(next)
  })

  it('composes again when the missions option changes, and keeps the plan when it stays absent', () => {
    const on = { ...worked.draft.options, missions: true }
    expect(recompose(worked.draft, on, input).report.planKept).toBe(false)
    expect(recompose(worked.draft, { ...worked.draft.options }, input).report.planKept).toBe(true)
  })

  it('composes the curve page when the host asks for it, keeps the plan when the option stays off, and drops the page when it is withdrawn', () => {
    // absent, false and the hour in the foot are the same plan: nothing is composed again
    expect(
      recompose(worked.draft, { ...worked.draft.options, timeline: false }, input).report.planKept,
    ).toBe(true)
    expect(
      recompose(worked.draft, { ...worked.draft.options, hourFooter: true }, input).report.planKept,
    ).toBe(true)

    const on = recompose(worked.draft, { ...worked.draft.options, timeline: true }, input)
    expect(on.report.planKept).toBe(false)
    expect(on.draft.plan.pages.filter((p) => p.template === 'timeline')).toHaveLength(1)
    expect(on.draft.plan.histogram!.reduce((a, b) => a + b, 0)).toBe(input.photos.length)
    expect(draftViolations(on.draft, facts)).toEqual([])
    // the host's own work stays
    expect(on.draft.edits.texts).toEqual({ title: 'Nos 30 ans' })

    const off = recompose(on.draft, { ...on.draft.options, timeline: false }, input)
    expect(off.draft.plan.pages.some((p) => p.template === 'timeline')).toBe(false)
    expect(off.draft.plan.histogram).toBeUndefined()
  })

  it('composes again when the guest book object changes (the pages hold other messages), and keeps the plan when it stays', () => {
    const cards = { ...worked.draft.options, guestbook: 'cards' as const }
    expect(recompose(worked.draft, cards, input).report.planKept).toBe(false)
    expect(
      recompose(worked.draft, { ...worked.draft.options, guestbook: 'auto' as const }, input).report
        .planKept,
    ).toBe(true)
  })

  it('composes again when a style change turns the columns object into La Gazette’s own letters, which group otherwise', () => {
    const columns = {
      ...worked.draft.options,
      guestbook: 'columns' as const,
      style: 'classique' as BookStyle,
    }
    const gazette = { ...columns, style: 'gazette' as BookStyle }
    expect(recompose({ ...worked.draft, options: columns }, gazette, input).report.planKept).toBe(
      false,
    )
  })

  it('keeps the plan on a change of style when every page keeps a template the style allows', () => {
    const quiet = findCase((c) => c.draft.plan.chapters.length >= 2, 'classique')
    const next = { ...quiet.draft.options, style: 'souvenir' as BookStyle }
    const result = recompose(quiet.draft, next, quiet.input)
    expect(result.report.planKept).toBe(result.draft.plan === quiet.draft.plan)
    expect(result.draft.options.style).toBe('souvenir')
    expect(draftViolations(result.draft, quiet.facts)).toEqual([])
  })

  it('composes again when the new style has no whole pages (spec 53, P12)', () => {
    const quiet = findCase(
      (c) => c.draft.plan.pages.some((p) => p.template === 'bleedPage'),
      'classique',
    )
    const next = { ...quiet.draft.options, style: 'souvenir' as BookStyle }
    const { draft: after, report } = recompose(quiet.draft, next, quiet.input)
    expect(report.planKept).toBe(false)
    expect(after.plan.pages.filter((p) => p.template.startsWith('bleed'))).toEqual([])
  })

  it('composes again when the style opens chapters another way, and says what the host arranged by hand', () => {
    const next = { ...worked.draft.options, style: 'planche' as const }
    const { draft: after, report } = recompose(worked.draft, next, input)
    expect(report.planKept).toBe(false)
    expect(report.rearrangedPages).toBeGreaterThan(0)
    expect(after.plan.pages.some((p) => p.template === 'contactSheet')).toBe(true)
    expect(draftViolations(after, facts)).toEqual([])
  })

  it('keeps every text, caption, focal point, cover and dedication of the host', () => {
    const next = { ...worked.draft.options, style: 'gazette' as const }
    const { draft: after } = recompose(worked.draft, next, input)
    expect(after.edits.texts).toEqual({ title: 'Nos 30 ans' })
    expect(after.edits.dedication).toEqual({ text: 'Pour vous', signature: 'Léa' })
    expect(after.edits.captions[worked.photo]).toEqual({ mode: 'own', text: 'Ma légende' })
    expect(after.edits.focal[worked.photo]).toEqual({ x: 0.3, y: 0.7 })
    expect(after.edits.coverPhoto).toBe(worked.photo)
    expect(after.edits.chapters[0]).toEqual({ title: 'Le début' })
  })

  it('does not bring back a photograph the host took out', () => {
    const next = {
      ...worked.draft.options,
      selection: { kind: 'all' as const },
      style: 'magazine' as const,
    }
    const { draft: after } = recompose(worked.draft, next, input)
    expect(JSON.stringify(after.plan.pages)).not.toContain(`"${worked.removed}"`)
    expect(after.edits.removedPhotos).toEqual([worked.removed])
  })

  it('loses the titles of the chapters that no longer exist, and says which', () => {
    const next = {
      ...worked.draft.options,
      selection: { kind: 'best' as const, target: 60 as const },
      style: 'planche' as const,
    }
    const { draft: after, report } = recompose(worked.draft, next, input)
    const lost = report.lostChapterTitles
    expect(lost).toEqual(lost.filter((index) => index >= after.plan.chapters.length))
    expect(
      Object.keys(after.edits.chapters)
        .map(Number)
        .every((index) => index < after.plan.chapters.length),
    ).toBe(true)
    if (after.plan.chapters.length < 3) expect(lost).toEqual([2])
  })

  it('keeps the unticked messages out and the chosen quote in', () => {
    const book = draft.plan.pages.find((p) => p.template === 'messages')!.messageIds!
    const fit = book.find(
      (id) => facts.messages.get(id)!.length >= 40 && facts.messages.get(id)!.length <= 280,
    )!
    let d = must(draft, {
      op: 'setGuestbook',
      messageId: book.find((id) => id !== fit)!,
      included: false,
    })
    d = must(d, { op: 'setQuote', messageId: fit })
    const { draft: after } = recompose(d, { ...d.options, style: 'riso' }, input)
    expect(JSON.stringify(after.plan.pages)).not.toContain(`"${d.edits.guestbook.excluded[0]}"`)
    expect(after.edits.guestbook.quote).toBe(fit)
    expect(draftViolations(after, facts)).toEqual([])
  })

  it('never gives a page the id of a page that existed', () => {
    const { draft: after } = recompose(
      worked.draft,
      { ...worked.draft.options, style: 'collection' },
      input,
    )
    const old = new Set(worked.draft.plan.pages.map(idOf))
    // The host's own pages are named by their entries (the dedication, a page of text) and keep their names.
    const made = after.plan.pages.filter(
      (p) => p.template !== 'dedication' && p.template !== 'textPage',
    )
    expect(made.every((p) => !old.has(idOf(p)))).toBe(true)
    expect(after.pageSeq).toBeGreaterThan(worked.draft.pageSeq)
  })

  it('a book the host did not touch rearranges no page', () => {
    const { report } = recompose(draft, { ...draft.options, style: 'planche' }, input)
    expect(report.rearrangedPages).toBe(0)
    expect(report.planKept).toBe(false)
  })
})

describe('recompose: the cover and the opener (spec 49, PR 2)', () => {
  const quiet = findCase((c) => c.draft.plan.chapters.length >= 2, 'classique')

  it('keeps the plan for a cover, and for an opener that is only drawn differently', () => {
    for (const patch of [
      { cover: 'cahier' as const },
      { opener: 'hour' as const },
      { opener: 'tab' as const },
    ]) {
      const result = recompose(quiet.draft, { ...quiet.draft.options, ...patch }, quiet.input)
      expect(result.report.planKept, JSON.stringify(patch)).toBe(true)
    }
  })

  it('composes again when the opener asks for another layout', () => {
    for (const opener of ['contact', 'bandeau'] as const) {
      const result = recompose(quiet.draft, { ...quiet.draft.options, opener }, quiet.input)
      expect(result.report.planKept, opener).toBe(false)
    }
  })
})
