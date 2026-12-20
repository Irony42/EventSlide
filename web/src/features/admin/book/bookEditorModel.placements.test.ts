import { describe, expect, it } from 'vitest'
import { aBookDraftPreview } from '../../../testing/renderWithProviders'
import { placeOf, placementsOf } from './bookEditorModel'

describe('placementsOf', () => {
  it('lists every photograph of the pages the preview draws, in reading order, with its page number', () => {
    const places = placementsOf(aBookDraftPreview())
    expect(places.length).toBeGreaterThan(0)
    expect(places.map((place) => place.number)).toEqual(
      [...places.map((place) => place.number)].sort((a, b) => a - b),
    )
  })

  it('leaves out the pages that have no id: only a draft names its pages', () => {
    const base = aBookDraftPreview()
    const places = placementsOf({
      ...base,
      pages: base.pages.map((page) => ({ ...page, id: null })),
    })
    expect(places).toEqual([])
  })

  it('finds a photograph on the page it was touched on, not only at its first place (a mission sheet holds copies)', () => {
    const preview = aBookDraftPreview()
    const places = placementsOf(preview)
    const first = places[0]!
    expect(placeOf(preview, first.photo.id)?.pageId).toBe(first.pageId)
    const copy = {
      ...preview,
      pages: preview.pages.map((page, i) =>
        i === preview.pages.length - 1
          ? { ...page, photos: [first.photo], slots: [first.page.slots[0]!] }
          : page,
      ),
    }
    const later = placementsOf(copy)
      .filter((p) => p.photo.id === first.photo.id)
      .at(-1)!
    expect(later.pageId).not.toBe(first.pageId)
    expect(placeOf(copy, first.photo.id, later.pageId)?.pageId).toBe(later.pageId)
    expect(placeOf(copy, first.photo.id, 'nowhere')).toBeNull()
  })
})
