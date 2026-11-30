import { describe, expect, it } from 'vitest'
import {
  addPractical,
  draftsOf,
  kindsLeft,
  movePractical,
  practicalInput,
  practicalPreview,
  type PracticalDraft,
} from './practicalDrafts'

const block = (patch: Partial<PracticalDraft> = {}): PracticalDraft => ({
  key: 'k',
  kind: 'dress',
  title: '',
  text: 'Chic',
  url: '',
  ...patch,
})

describe('the practical blocks as the host edits them (spec 33)', () => {
  it('reads the server’s blocks as plain strings, each with a key of its own', () => {
    const drafts = draftsOf([
      { kind: 'gifts', title: null, text: 'Cagnotte', url: 'https://www.leetchi.com/c/lea' },
      { kind: 'other', title: 'Photos', text: 'Mur', url: null },
    ])
    expect(drafts.map(({ key: _key, ...rest }) => rest)).toEqual([
      { kind: 'gifts', title: '', text: 'Cagnotte', url: 'https://www.leetchi.com/c/lea' },
      { kind: 'other', title: 'Photos', text: 'Mur', url: '' },
    ])
    expect(new Set(drafts.map((draft) => draft.key)).size).toBe(2)
  })

  it('offers every kind once, and "Autre" as often as there is room', () => {
    const blocks = [block({ kind: 'dress' }), block({ kind: 'other' })]
    expect(kindsLeft(blocks)).toEqual(['stay', 'travel', 'kids', 'gifts', 'other'])
  })

  it('adds an empty block of the kind chosen, at the end', () => {
    const next = addPractical([block()], 'stay')
    expect(next.map((draft) => [draft.kind, draft.text])).toEqual([
      ['dress', 'Chic'],
      ['stay', ''],
    ])
  })

  it('moves a block up and down, and leaves the list as it is at an edge', () => {
    const a = block({ key: 'a' })
    const b = block({ key: 'b', kind: 'stay' })
    expect(movePractical([a, b], 1, -1).map((draft) => draft.key)).toEqual(['b', 'a'])
    expect(movePractical([a, b], 0, 1).map((draft) => draft.key)).toEqual(['b', 'a'])
    expect(movePractical([a, b], 0, -1)).toEqual([a, b])
    expect(movePractical([a, b], 1, 1)).toEqual([a, b])
  })

  it('saves the blocks that have a text, a title for "Autre" only, and an empty link as none', () => {
    expect(
      practicalInput([
        block({ title: 'ignored', url: '  ' }),
        block({ kind: 'stay', text: '   ' }),
        block({ kind: 'other', title: 'Photos', text: 'Mur', url: 'https://a.fr' }),
        block({ kind: 'other', title: ' ', text: 'Sans titre' }),
      ]),
    ).toEqual([
      { kind: 'dress', title: null, text: 'Chic', url: null },
      { kind: 'other', title: 'Photos', text: 'Mur', url: 'https://a.fr' },
      { kind: 'other', title: null, text: 'Sans titre', url: null },
    ])
  })

  it('draws a link on the preview only once it reads as an https address', () => {
    const shown = practicalPreview([
      block({ url: 'https://www.leetchi.com/c/lea' }),
      block({ kind: 'stay', url: 'https://www' }),
      block({ kind: 'travel', url: 'javascript:alert(1)' }),
    ])
    expect(shown.map((item) => item.url)).toEqual(['https://www.leetchi.com/c/lea', null, null])
  })
})
