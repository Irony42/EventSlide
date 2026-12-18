import { existsSync, readdirSync } from 'node:fs'
import { basename, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BOOK_STYLES } from '../../../domain/book/bookOptionsV2'
import { BOOK_STYLE_DEFS } from '../../../domain/book/bookStyles'
import { BOOK_FACE_FILES, FONT_DIRECTORY, covers, facesOf } from './bookFonts'

describe('facesOf', () => {
  it.each(BOOK_STYLES)('gives %s a file for each role, all of which exist', (style) => {
    const faces = facesOf(BOOK_STYLE_DEFS[style])

    for (const path of [...Object.values(faces.paths), faces.fallback.regular, faces.fallback.bold]) {
      expect(existsSync(path), path).toBe(true)
    }
  })

  it('uses the designed faces of the spec, and keeps the Noto family of the style as the fallback', () => {
    const names = (style: 'classique' | 'magazine' | 'souvenir' | 'noir' | 'riso'): string[] => {
      const { caption, ...roles } = facesOf(BOOK_STYLE_DEFS[style]).paths
      return [...Object.values(roles), caption].map((path) => basename(path))
    }

    expect(names('classique')).toEqual([
      'CormorantGaramond-SemiBold.ttf',
      'CormorantGaramond-Italic.ttf',
      'Inter-SemiBold.ttf',
      'CormorantGaramond-Italic.ttf',
    ])
    expect(names('magazine')).toEqual([
      'Fraunces-Black.ttf',
      'Inter-Regular.ttf',
      'Inter-SemiBold.ttf',
      'Inter-Regular.ttf',
    ])
    expect(names('souvenir')).toEqual([
      'Caveat-Bold.ttf',
      'Caveat-Regular.ttf',
      'Caveat-Bold.ttf',
      'Caveat-Regular.ttf',
    ])
    expect(names('noir')).toEqual([
      'LibreCaslonDisplay-Regular.ttf',
      'LibreCaslonText-Regular.ttf',
      'LibreCaslonText-Italic.ttf',
      'LaBelleAurore-Regular.ttf',
    ])
    // The Riso book: Bricolage Grotesque, the static 400 (opsz 12) body and 800 (opsz 96) title cuts of its variable font.
    expect(names('riso')).toEqual([
      'BricolageGrotesque-ExtraBold.ttf',
      'BricolageGrotesque-Regular.ttf',
      'BricolageGrotesque-ExtraBold.ttf',
      'BricolageGrotesque-Regular.ttf',
    ])
    for (const style of BOOK_STYLES) {
      const faces = facesOf(BOOK_STYLE_DEFS[style])
      expect(Object.values(faces.designed), style).toEqual([true, true, true, true])
    }
    expect(facesOf(BOOK_STYLE_DEFS.classique).fallback.regular).toContain('NotoSerif-Regular')
    expect(facesOf(BOOK_STYLE_DEFS.magazine).fallback.bold).toContain('NotoSans-Bold')
  })
})

const shippedFaces = (): string[] => readdirSync(FONT_DIRECTORY).filter((name) => name.endsWith('.ttf'))

describe('the files the styles name (spec 46: a missing file is a failure, not a silent Noto)', () => {
  /** The licence file of a family is `OFL-<Family>.txt`; the one family whose file name says more than its licence does. */
  const LICENCE_NAME: Readonly<Record<string, string>> = {
    CormorantGaramond: 'Cormorant',
    NotoSans: 'Noto',
    NotoSerif: 'Noto',
  }
  const shipped = readdirSync(FONT_DIRECTORY)

  it('has a row for every style, with its three roles and, for a handwritten caption, a fourth', () => {
    expect(Object.keys(BOOK_FACE_FILES).sort()).toEqual([...BOOK_STYLES].sort())
    for (const files of Object.values(BOOK_FACE_FILES)) {
      expect(Object.keys(files).filter((role) => role !== 'caption').sort()).toEqual(['authors', 'body', 'title'])
    }
  })

  it.each(Object.entries(BOOK_FACE_FILES).flatMap(([style, files]) => Object.values(files).map((file) => [style, file])))(
    '%s names %s, which is in the repository',
    (_style, file) => {
      expect(shipped).toContain(file)
    },
  )

  it('ships the licence of every family it embeds', () => {
    const families = new Set(
      shipped.filter((name) => name.endsWith('.ttf')).map((name) => name.split('-')[0] as string),
    )

    for (const family of families) {
      expect(shipped, family).toContain('OFL-' + (LICENCE_NAME[family] ?? family) + '.txt')
    }
  })
})

describe('the glyphs of the seven languages', () => {
  /** What the table of the book's words and the guests' names need beyond ASCII: fr, de, en, es, it, nl, pt. */
  const SEVEN_LANGUAGES = 'àâäçéèêëîïôöùûüÿœæÀÉÈÇ ßÄÖÜ ñáíóúÑ ãõÃÕ ĳĲ ìòÌ'

  /**
   * What a face cannot draw among the seven languages: a text with one goes whole to the Noto fallback.
   * La Belle Aurore (the Album noir's handwritten captions) has neither ĳ nor Ĳ; Barlow and Barlow Condensed
   * (the Collection) have the ĳ but no Ĳ; Source Serif 4 (the Gazette's body, bylines and captions) has neither.
   */
  const LACKS: Readonly<Record<string, string>> = {
    'LaBelleAurore-Regular.ttf': 'ĳĲ',
    'Barlow-Regular.ttf': 'Ĳ',
    'Barlow-SemiBold.ttf': 'Ĳ',
    'BarlowCondensed-ExtraBoldItalic.ttf': 'Ĳ',
    'SourceSerif4-Regular.ttf': 'ĳĲ',
    'SourceSerif4-Italic.ttf': 'ĳĲ',
  }

  it.each(shippedFaces())('%s draws accents, ß, ñ, ã, õ and ĳ', (file) => {
    const path = join(FONT_DIRECTORY, file)
    const lacks = LACKS[file]
    if (lacks !== undefined) {
      const rest = [...lacks].reduce((text, char) => text.replaceAll(char, ''), SEVEN_LANGUAGES)
      expect(covers(path, rest), file).toBe(true)
      for (const char of lacks) expect(covers(path, char), file + ' ' + char).toBe(false)
      return
    }
    expect(covers(path, SEVEN_LANGUAGES), file).toBe(true)
  })
})

describe('covers', () => {
  const sans = facesOf(BOOK_STYLE_DEFS.magazine).fallback.regular

  it('knows Latin, Polish, Turkish, Greek and Cyrillic, spaces and controls aside', () => {
    for (const text of ['Zoë', 'Łukasz Żółć', 'Çağrı Şeker', 'Ελληνικά', 'Привет, мир', 'a b\tc\u0085']) {
      expect(covers(sans, text), text).toBe(true)
    }
  })

  it('refuses a string with one glyph the face lacks, whole', () => {
    expect(covers(sans, 'Zoë 漢字')).toBe(false)
    expect(covers(sans, 'שלום')).toBe(false)
  })

  it('knows that Fraunces has no Cyrillic, so a Russian caption goes whole to the fallback', () => {
    const fraunces = facesOf(BOOK_STYLE_DEFS.magazine).paths.title

    expect(covers(fraunces, 'Léa et Zoë')).toBe(true)
    expect(covers(fraunces, 'Привет')).toBe(false)
  })

  it('knows Inter, which covers Latin, Greek and Cyrillic', () => {
    const inter = facesOf(BOOK_STYLE_DEFS.magazine).paths.body

    expect(covers(inter, 'Привет, Ελληνικά, Łukasz')).toBe(true)
  })

  it('reads a file once', () => {
    expect(covers(sans, 'a')).toBe(true)
    expect(covers(sans, 'b')).toBe(true)
  })
})
