import { describe, expect, it } from 'vitest'
import { aBookDraft } from '../../../testing/renderWithProviders'
import { withUnsaved } from './bookUnsaved'

const draft = () => {
  const base = aBookDraft()
  return {
    ...base,
    edits: {
      ...base.edits,
      textPages: [
        { id: 't1', chapter: null, title: 'Avant', text: 'avant' },
        { id: 't2', chapter: null, title: 'Autre', text: 'autre' },
      ],
    },
  }
}

describe('withUnsaved: what the fields show while a text is not saved', () => {
  it('holds every kind of typed text over the draft’s own', () => {
    const shown = withUnsaved(draft(), [
      { op: 'setCaption', photoId: 'p1', caption: { mode: 'own', text: 'légende' } },
      { op: 'setText', key: 'title', text: 'titre' },
      { op: 'setChapterText', chapter: 0, field: 'title', text: 'chapitre' },
      { op: 'setDedication', value: { text: 'à vous', signature: 'nous' } },
      { op: 'setTextPage', id: 't1', title: 'Après', text: 'après' },
    ]).edits

    expect(shown.captions['p1']).toEqual({ mode: 'own', text: 'légende' })
    expect(shown.texts['title']).toBe('titre')
    expect(shown.chapters[0]).toEqual({ title: 'chapitre' })
    expect(shown.dedication).toEqual({ text: 'à vous', signature: 'nous' })
    expect(shown.textPages.map((page) => page.text)).toEqual(['après', 'autre'])
  })

  it('shows an emptied text as the automatic one again', () => {
    const own = withUnsaved(draft(), [
      { op: 'setText', key: 'title', text: 'titre' },
      { op: 'setChapterText', chapter: 0, field: 'title', text: 'chapitre' },
      { op: 'setCaption', photoId: 'p1', caption: { mode: 'hidden' } },
    ])
    const shown = withUnsaved(own, [
      { op: 'setText', key: 'title', text: null },
      { op: 'setChapterText', chapter: 0, field: 'title', text: null },
      { op: 'setCaption', photoId: 'p1', caption: null },
    ]).edits

    expect(shown.texts['title']).toBeUndefined()
    expect(shown.chapters[0]).toEqual({})
    expect(shown.captions['p1']).toBeUndefined()
  })
})
