import { describe, expect, it } from 'vitest'
import { BOOK_COVERS, BOOK_OPENERS, BOOK_STYLES } from './bookOptionsV2'
import { resolveStyleDef } from './bookStyleResolve'
import { BOOK_STYLE_DEFS } from './bookStyles'

describe('resolveStyleDef (spec 49, 5.3)', () => {
  it.each(BOOK_STYLES)(
    'is the style as it always was when no option is chosen, for %s',
    (style) => {
      const def = BOOK_STYLE_DEFS[style]
      expect(resolveStyleDef(style, {})).toBe(def)
      expect(resolveStyleDef(def, { cover: 'auto', opener: 'auto' })).toBe(def)
      expect(resolveStyleDef(style, { cover: undefined, opener: undefined })).toBe(def)
    },
  )

  it('replaces the cover and the opener, and only them, whatever the style', () => {
    for (const style of BOOK_STYLES) {
      for (const cover of BOOK_COVERS.filter((c) => c !== 'auto')) {
        expect(resolveStyleDef(style, { cover }).cover).toBe(cover)
      }
      for (const opener of BOOK_OPENERS.filter((o) => o !== 'auto')) {
        expect(resolveStyleDef(style, { opener }).chapterOpener).toBe(opener)
      }
    }
    const resolved = resolveStyleDef('magazine', { cover: 'cloth', opener: 'tab' })
    expect(resolved).toEqual({
      ...BOOK_STYLE_DEFS.magazine,
      cover: 'cloth',
      chapterOpener: 'tab',
    })
  })

  it('keeps the identity of the style: the tests that hold to it read `id`, not the resolved values', () => {
    expect(resolveStyleDef('noir', { cover: 'plain', opener: 'flat' }).id).toBe('noir')
    expect(BOOK_STYLE_DEFS.noir.cover).toBe('cloth')
  })

  it('does not touch the table of styles', () => {
    resolveStyleDef('classique', { cover: 'roll' })
    expect(BOOK_STYLE_DEFS.classique.cover).toBe('plain')
  })
})
