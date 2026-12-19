import { describe, expect, it } from 'vitest'
import { aBookDraftPreview } from '../../../testing/renderWithProviders'
import { placementsOf } from './bookEditorModel'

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
})
