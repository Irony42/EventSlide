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
const NOTICE = readFileSync(join(ROOT, 'NOTICE'), 'utf8').replace(/\s+/g, ' ')

interface Face {
  family: string
  file: string
  style: string
  weight: string
}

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

const slug = (family: string): string => family.replace(/\s+/g, '')

describe('web font faces', () => {
  it('declares faces', () => {
    expect(faces.length).toBeGreaterThan(40)
  })

  it('points every face at a file that is there', () => {
    for (const face of faces) {
      expect(face.file, face.family).not.toBe('')
      expect(existsSync(join(ROOT, 'web/src/design-system/fonts', face.file)), face.file).toBe(true)
    }
  })

  it('ships latin and latin-ext for every face', () => {
    for (const face of faces) {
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
      expect(existsSync(join(ROOT, `web/public/licenses/OFL-${slug(family)}.txt`)), family).toBe(
        true,
      )
    }
  })

  it('lists every web family in NOTICE', () => {
    for (const family of new Set(faces.map((f) => f.family))) {
      expect(NOTICE, family).toContain(family)
    }
  })

  it('declares the families both tracks of spec 46 share (P0)', () => {
    const has = (family: string, style: string, weight: string): boolean =>
      faces.some((f) => f.family === family && f.style === style && f.weight === weight)
    expect(has('Libre Franklin', 'normal', '400 700')).toBe(true)
    for (const weight of ['500', '600', '700'])
      expect(has('Barlow Condensed', 'normal', weight)).toBe(true)
    expect(has('Barlow Condensed', 'italic', '800')).toBe(true)
    expect(has('Bricolage Grotesque', 'normal', '400')).toBe(true)
    expect(has('Bricolage Grotesque', 'normal', '800')).toBe(true)
    expect(has('Playfair Display', 'normal', '900')).toBe(true)
  })
})
