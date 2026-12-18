import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * The web faces are bundled, never fetched (ADR 0010, principle 7), and each one ships with its
 * licence. This holds `tokens.css` to that: every `@font-face` names a file that exists, in the
 * two subsets, and every family has its OFL text in `web/public/licenses/` and a line in `NOTICE`.
 * The families spec 46's two tracks share (P0) are named, so dropping one breaks the build.
 */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const TOKENS = readFileSync(join(ROOT, 'web/src/design-system/tokens.css'), 'utf8')
const NOTICE_FULL = readFileSync(join(ROOT, 'NOTICE'), 'utf8').replace(/\s+/g, ' ')
// Only the bullet about the web faces counts: a family name elsewhere in NOTICE must not pass.
const WEB_BULLET_START = 'the web application bundles self-hosted woff2'
const NOTICE = NOTICE_FULL.slice(NOTICE_FULL.indexOf(WEB_BULLET_START)).split(' - ')[0] ?? ''

interface Face {
  family: string
  file: string
  style: string
  weight: string
}

const blocks: string[] = [...TOKENS.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => m[1] ?? '')

const faces: Face[] = [...TOKENS.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => {
  const body = m[1] ?? ''
  const pick = (re: RegExp): string => re.exec(body)?.[1] ?? ''
  return {
    // `'Fraunces Italic'` and the like are upright aliases over an italic file (ADR 0010).
    family: pick(/font-family:\s*'([^']+)'/).replace(/ Italic$/, ''),
    file: pick(/url\('\.\/fonts\/([^']+)'\)/),
    style: pick(/font-style:\s*(\w+)/) || 'normal',
    weight: pick(/font-weight:\s*([\d ]+);/).trim(),
  }
})

// Google ships one file for these (no latin-ext split): it carries the French, German, Spanish... letters.
const LATIN_ONLY = new Set(['Bowlby One', 'Playwrite FR Moderne', 'Stardos Stencil'])

const slug = (family: string): string => family.replace(/\s+/g, '')
/** The family a licence and the NOTICE name: a print alias (`Inter Print`) is the same typeface. */
const base = (family: string): string =>
  family === 'Bricolage Print' ? 'Bricolage Grotesque' : family.replace(/ Print$/, '')

describe('web font faces', () => {
  it('declares faces', () => {
    expect(faces.length).toBeGreaterThan(40)
  })

  it('points every face at a file that is there', () => {
    for (const face of faces) {
      expect(face.file, face.family).not.toBe('')
      const path = join(ROOT, 'web/src/design-system/fonts', face.file)
      expect(existsSync(path), face.file).toBe(true)
      const bytes = readFileSync(path)
      expect(bytes.subarray(0, 4).toString('latin1'), `${face.file} is not woff2`).toBe('wOF2')
      expect(bytes.length, `${face.file} is truncated`).toBeGreaterThan(1000)
    }
  })

  it('swaps every face in and gives it a unicode-range', () => {
    for (const body of blocks) {
      expect(body, body).toContain('font-display: swap')
      expect(body, body).toContain('unicode-range')
    }
  })

  it('ships latin and latin-ext for every face', () => {
    for (const face of faces) {
      // Google publishes no latin-ext subset of Bowlby One: the French, German, Spanish, Italian and
      // Portuguese letters are all in its latin subset, and a rarer letter falls back to the next face.
      if (LATIN_ONLY.has(face.family)) continue
      const twin = face.file.endsWith('-latin-ext.woff2')
        ? face.file.replace('-latin-ext.woff2', '-latin.woff2')
        : face.file.replace('-latin.woff2', '-latin-ext.woff2')
      expect(
        faces.some((f) => f.file === twin),
        `${face.file} lacks ${twin}`,
      ).toBe(true)
    }
  })

  it('keeps the licence of every family beside the faces', () => {
    for (const family of new Set(faces.map((f) => f.family))) {
      expect(
        existsSync(join(ROOT, `web/public/licenses/OFL-${slug(base(family))}.txt`)),
        family,
      ).toBe(true)
    }
  })

  it('lists every web family in NOTICE', () => {
    for (const family of new Set(faces.map((f) => f.family))) {
      expect(NOTICE, family).toContain(base(family))
    }
  })

  it('declares the families both tracks of spec 46 share (P0)', () => {
    const has = (family: string, style: string, weight: string): boolean =>
      faces.some((f) => f.family === family && f.style === style && f.weight === weight)
    expect(has('Libre Franklin', 'normal', '400 700')).toBe(true)
    for (const weight of ['500', '600', '700'])
      expect(has('Barlow Condensed', 'normal', weight)).toBe(true)
    expect(has('Barlow Condensed', 'italic', '800')).toBe(true)
    expect(has('Bricolage Print', 'normal', '400')).toBe(true)
    expect(has('Bricolage Grotesque', 'normal', '800')).toBe(true)
    expect(has('Playfair Display', 'normal', '900')).toBe(true)
  })

  it('declares Playwrite FR Moderne, the pen of Seyès (spec 46, P7), with all the letters of the seven languages', () => {
    expect(faces.some((f) => f.family === 'Playwrite FR Moderne' && f.weight === '400')).toBe(true)
    const body = blocks.find((b) => b.includes("'Playwrite FR Moderne'")) ?? ''
    // ß ñ ã õ ĳ and the typographic quotes live in latin-ext or the general punctuation range.
    for (const range of ['U+0100-02BA', 'U+2000-206F']) expect(body).toContain(range)
  })

  it('declares the faces of Quine and Grille (spec 46, P1)', () => {
    const has = (family: string, weight: string): boolean =>
      faces.some((f) => f.family === family && f.style === 'normal' && f.weight === weight)
    expect(has('Bowlby One', '400')).toBe(true)
    expect(has('Rubik', '700')).toBe(true)
    expect(has('Bricolage Print', '500')).toBe(true)
    expect(has('Bricolage Print', '700')).toBe(true)
    expect(has('Inter Tight', '700 800')).toBe(true)
    expect(has('Inter Print', '400 600')).toBe(true)
  })

  it('declares the faces of Carreau, Conserve and Fanzine (spec 46, P2)', () => {
    const has = (family: string, weight: string): boolean =>
      faces.some((f) => f.family === family && f.style === 'normal' && f.weight === weight)
    expect(has('Gloock', '400')).toBe(true)
    expect(has('Alfa Slab One', '400')).toBe(true)
    expect(has('Archivo Black', '400')).toBe(true)
    expect(has('Courier Prime', '400')).toBe(true)
    expect(has('Courier Prime', '700')).toBe(true)
    // Conserve and Fanzine also read faces P0 and the ambiances brought.
    expect(has('Caveat', '400 700')).toBe(true)
    expect(faces.some((f) => f.family === 'Playfair Display' && f.style === 'italic')).toBe(true)
  })

  it('declares the faces of the Ronéo invitation (spec 46, P8)', () => {
    const has = (family: string, weight: string): boolean =>
      faces.some((f) => f.family === family && f.style === 'normal' && f.weight === weight)
    expect(has('Stardos Stencil', '700')).toBe(true)
    expect(has('Courier Prime', '400')).toBe(true)
    expect(has('Courier Prime', '700')).toBe(true)
  })

  it('declares the faces of the Bocal and Cuvée invitations (spec 46, P10)', () => {
    const has = (family: string, style: string, weight: string): boolean =>
      faces.some((f) => f.family === family && f.style === style && f.weight === weight)
    expect(has('Shantell Sans', 'normal', '600 700')).toBe(true)
    expect(has('Bodoni Moda', 'normal', '700')).toBe(true)
    expect(has('Bodoni Moda', 'italic', '500')).toBe(true)
  })

  it('declares the faces of the Carnet de bal invitation (spec 46, P9)', () => {
    const has = (style: string, weight: string): boolean =>
      faces.some((f) => f.family === 'Old Standard TT' && f.style === style && f.weight === weight)
    expect(has('normal', '400')).toBe(true)
    expect(has('normal', '700')).toBe(true)
    expect(has('italic', '400')).toBe(true)
  })
})
