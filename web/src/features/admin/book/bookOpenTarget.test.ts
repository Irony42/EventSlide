import { describe, expect, it } from 'vitest'
import {
  aBookDraftPreview,
  aPreviewPage,
  aPreviewPhoto,
} from '../../../testing/renderWithProviders'
import { findTarget } from './bookOpenTarget'
import { placementsOf } from './bookEditorModel'

const slot = {
  x: 0,
  y: 0,
  w: 50,
  h: 50,
  hero: false,
  contain: false,
  caption: { room: 0, box: null, credit: null },
}

/** The photograph `p1` on two pages, as a mission repeats it. */
const twice = () => {
  const base = aBookDraftPreview()
  const page = (id: string) => aPreviewPage('single', [aPreviewPhoto('p1')], [], [slot], { id })
  return { ...base, pages: [page('a'), page('b')] }
}

describe('the target chosen on the workshop’s book, in the draft’s own pages', () => {
  it('is the photograph on the page it was touched on, among its copies', () => {
    const preview = twice()
    const [first, second] = placementsOf(preview)
    expect(findTarget(preview, { kind: 'photo', photoId: 'p1', number: second!.number! })).toEqual({
      face: second!.face,
      place: second,
    })
    // A page that moved in the draft: the photograph is still found, at its first place.
    expect(findTarget(preview, { kind: 'photo', photoId: 'p1', number: 99 })?.face).toBe(
      first!.face,
    )
  })

  it('is nothing when the draft does not draw it', () => {
    expect(findTarget(twice(), { kind: 'photo', photoId: 'gone', number: 1 })).toBeNull()
    expect(findTarget(twice(), { kind: 'text', textKey: 'dedication' })).toBeNull()
  })
})
