import { describe, expect, it } from 'vitest'
import { draftCase } from '../../../domain/book/testing/draftFixtures'
import { emptyEdits, type BookDraft, type BookEdits } from '../../../domain/book/bookDraft'
import type { BookPhoto } from '../../../domain/book/bookInput'
import { Caption } from '../../../domain/photos/caption'
import type { GuestbookEntryId, PhotoId } from '../../../domain/shared/ids'
import { FakeBookTextMeasurer } from '../../testing/fakeBookTextMeasurer'
import { presentBookPages, type BookPresentFacts } from './presentBookPages'

const present = (draft: BookDraft, rows: readonly BookPhoto[], edits: BookEdits | null) => {
  const measurer = new FakeBookTextMeasurer()
  const facts: BookPresentFacts = {
    options: draft.options,
    rows,
    captions: new Map(rows.map((row) => [row.id, null])),
    messages: new Map<GuestbookEntryId, { text: string; guestId: null }>(),
    videos: 0,
    voices: 0,
    startsAt: new Date(0),
    accentHue: 30,
  }
  const preview = presentBookPages(
    draft.plan,
    facts,
    { names: new Map(), prompts: new Map(), edits },
    measurer,
  )
  return { preview, measurer, facts }
}

const album = () => {
  const { draft, input } = draftCase(3, 'classique', { includeGuestbook: false })
  return { draft, rows: input.photos }
}

describe('presentBookPages', () => {
  it("carries the page ids of a draft and says every text is the book's own", () => {
    const { draft, rows } = album()
    const { preview } = present(draft, rows, emptyEdits())
    expect(preview.pages.map((page) => page.id)).toEqual(draft.plan.pages.map((page) => page.id))
    expect(preview.pages.every((page) => page.id !== null)).toBe(true)
    expect(preview.textOrigins).toEqual({})
  })

  it('has no page id for a plan that was only composed', () => {
    const { draft, rows } = album()
    const plan = { ...draft.plan, pages: draft.plan.pages.map(({ id: _id, ...page }) => page) }
    const { preview } = present({ ...draft, plan }, rows, null)
    expect(preview.pages.every((page) => page.id === null)).toBe(true)
  })

  it('marks what the host wrote, shows his chapter titles, and measures them', () => {
    const { draft, rows } = album()
    const edits: BookEdits = {
      ...emptyEdits(),
      texts: { thanksTitle: 'Merci à tous', title: 'x'.repeat(80) },
      dedication: { text: 'Pour nous', signature: 'P.' },
      chapters: { 0: { title: 'Le début', subtitle: 'Vers 20 h' } },
      textPages: [{ id: 'tp1', chapter: 0, title: 'Mot', text: 'Bonsoir' }],
    }
    const { preview } = present(draft, rows, edits)
    expect(preview.textOrigins).toEqual({
      thanksTitle: 'host',
      title: 'host',
      dedication: 'host',
      'chapter:0:title': 'host',
      'chapter:0:subtitle': 'host',
      'textPage:tp1': 'host',
    })
    expect(preview.chapters[0]).toMatchObject({ title: 'Le début', subtitle: 'Vers 20 h' })
    expect(preview.chapters[1]?.title).not.toBe('Le début')
    expect(preview.fits.texts['thanksTitle']).toBe('ok')
    expect(preview.fits.texts['title']).not.toBe('ok')
  })

  it('applies the host captions (own text, hidden) and measures the ones it shows', () => {
    const { draft, rows } = album()
    const [shown, hidden, guest] = draft.plan.pages
      .flatMap((page) => page.slots.map((slot) => slot.photoId))
      .slice(0, 3) as [PhotoId, PhotoId, PhotoId]
    const edits: BookEdits = {
      ...emptyEdits(),
      captions: {
        [shown]: { mode: 'own', text: 'Notre légende' },
        [hidden]: { mode: 'hidden' },
      },
    }
    const { preview, facts } = present(draft, rows, edits)
    const captions = new Map(preview.pages.flatMap((p) => p.photos.map((q) => [q.id, q.caption])))
    expect(captions.get(shown)).toBe('Notre légende')
    expect(captions.get(hidden)).toBeNull()
    expect(captions.get(guest)).toBeNull()
    expect(preview.fits.captions[hidden]).toBeUndefined()
    expect(preview.fits.captions[shown]).toBe('ok')
    // a guest's caption is shown as written when captions are on, and not at all when they are off
    const written = { ...facts, captions: new Map([[guest, 'Santé !']]) }
    const on = presentBookPages(
      draft.plan,
      { ...written, options: { ...draft.options, showCaptions: true } },
      { names: new Map(), prompts: new Map(), edits: null },
      new FakeBookTextMeasurer(),
    )
    const off = presentBookPages(
      draft.plan,
      { ...written, options: { ...draft.options, showCaptions: false } },
      { names: new Map(), prompts: new Map(), edits: null },
      new FakeBookTextMeasurer(),
    )
    const captionOf = (p: typeof on) =>
      p.pages.flatMap((page) => page.photos).find((photo) => photo.id === guest)?.caption
    expect(captionOf(on)).toBe('Santé !')
    expect(captionOf(off)).toBeNull()
  })

  it('measures nothing for a host caption that is empty once made safe', () => {
    const { draft, rows } = album()
    const id = draft.plan.pages.flatMap((page) => page.slots)[0]!.photoId
    const edits = { ...emptyEdits(), captions: { [id]: { mode: 'own' as const, text: '   ' } } }
    const { preview } = present(draft, rows, edits)
    expect(preview.fits.captions[id]).toBeUndefined()
  })

  it('flags a guest caption that does not fit, and never rewrites it', () => {
    const { draft, rows } = album()
    const id = draft.plan.pages.flatMap((page) => page.slots)[0]!.photoId
    const long = 'très long '.repeat(Caption.maxLength).slice(0, Caption.maxLength).trim()
    const m = { measure: () => ({ fit: 'overflow' as const, size: 7 }) }
    const preview = presentBookPages(
      draft.plan,
      {
        ...present(draft, rows, null).facts,
        options: { ...draft.options, showCaptions: true },
        captions: new Map([[id, long]]),
      },
      { names: new Map(), prompts: new Map(), edits: emptyEdits() },
      m,
    )
    const shown = preview.pages.flatMap((page) => page.photos).find((photo) => photo.id === id)
    expect(shown?.caption).toBe(long)
    expect(preview.fits.captions[id]).toBe('overflow')
  })
})
