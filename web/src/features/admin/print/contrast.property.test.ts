import { describe, expect, it } from 'vitest'
import TOKENS from '../../../design-system/tokens.css?raw'
import { ratioOf, srgb, WHITE, type Srgb } from '../../../design-system/testing/srgb'
import { MIN_INK_CONTRAST } from './printKit'

/**
 * `--pd-tone` (spec 46 §4.4) is the event's hue at a fixed lightness, never a mix with black: a
 * mix leaves a pale hue (the yellow) at about 4 : 1 on white, under the 7 : 1 a QR needs. This holds
 * it, **for every hue of the circle**, to 7 : 1 against each paper the designs lay it on (the QR's
 * square, always white; the sand and ivory of the new designs) and 4.5 : 1 for text.
 *
 * It reads `tokens.css`, the single copy of the numbers (CLAUDE.md §3.2).
 */

const TONE = /--pd-tone:\s*([^;]+);/.exec(TOKENS)?.[1]?.trim()

/** The oklch(L% C hue) the tone resolves to, following one alias (`var(--print-ink-accent)`). */
const toneDefinition = (): { readonly l: number; readonly c: number } => {
  const alias = /^var\((--[a-z-]+)\)$/.exec(TONE ?? '')?.[1]
  const value =
    alias === undefined
      ? TONE
      : new RegExp(`${alias}:\\s*([^;]+);`).exec(
          TOKENS.slice(TOKENS.indexOf('[data-print-card]')),
        )?.[1]
  const found = /^oklch\(\s*([\d.]+)%\s+([\d.]+)\s+var\(--accent-hue\)\s*\)$/.exec(
    value?.trim() ?? '',
  )
  if (found?.[1] === undefined || found[2] === undefined) {
    throw new Error(`--pd-tone is not an oklch of the accent hue at a fixed lightness: ${TONE}`)
  }
  return { l: Number(found[1]) / 100, c: Number(found[2]) }
}

const hex = (value: string): Srgb => {
  const found = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(value)
  if (found === null) throw new Error(value)
  return [1, 2, 3].map((i) => parseInt(found[i] as string, 16) / 255) as unknown as Srgb
}

const token = (name: string): string => {
  const found = new RegExp(`${name}:\\s*(#[0-9a-f]{6});`, 'i').exec(TOKENS)?.[1]
  if (found === undefined) throw new Error(`${name} is not a hex colour in tokens.css`)
  return found
}

/** The grounds a one-colour ink is printed on: the QR's white square, and the designs' own papers. */
const PAPERS: readonly (readonly [string, Srgb])[] = [
  ['white (the QR square, Grille)', WHITE],
  ['Quine ivory', hex(token('--pd-quine-paper'))],
  ['Cahier Seyès paper', hex(token('--pd-seyes-paper'))],
  ['Ronéo paper', hex(token('--pd-roneo-paper'))],
  ['Ronéo tinted ground', hex(token('--pd-roneo-tint'))],
]

const HUES = Array.from({ length: 72 }, (_, index) => index * 5)

describe('Cahier Seyès', () => {
  it('writes in an ink that reads 7 : 1 on the paper and on the highlighter', () => {
    const ink = hex(token('--pd-seyes-ink'))
    expect(ratioOf(ink, hex(token('--pd-seyes-paper')))).toBeGreaterThanOrEqual(7)
    expect(ratioOf(ink, hex(token('--pd-seyes-highlight')))).toBeGreaterThanOrEqual(7)
  })
})

describe('Ronéo', () => {
  it('stamps in a red that reads 4.5 : 1 on its paper, and 3 : 1 (large bold text) on the tinted ground', () => {
    const stamp = hex(token('--pd-roneo-stamp'))
    expect(ratioOf(stamp, hex(token('--pd-roneo-paper')))).toBeGreaterThanOrEqual(4.5)
    expect(ratioOf(stamp, hex(token('--pd-roneo-tint')))).toBeGreaterThanOrEqual(3)
  })
})

describe('Carnet de bal', () => {
  it('prints in an ink that reads 7 : 1 on white and on the green band, and the graphite 4.5 : 1 on white', () => {
    const ink = hex(token('--pd-carnet-ink'))
    expect(ratioOf(ink, WHITE)).toBeGreaterThanOrEqual(7)
    expect(ratioOf(ink, hex(token('--pd-carnet-green')))).toBeGreaterThanOrEqual(7)
    expect(ratioOf(hex(token('--pd-carnet-graphite')), WHITE)).toBeGreaterThanOrEqual(4.5)
  })
})

describe('Bocal and Cuvée', () => {
  it('prints Bocal’s ink 7 : 1 on white, and its twine only as a line', () => {
    expect(ratioOf(hex(token('--pd-bocal-ink')), WHITE)).toBeGreaterThanOrEqual(7)
  })

  it('prints Cuvée’s wax 7 : 1 and its grey 4.5 : 1 on white', () => {
    expect(ratioOf(hex(token('--pd-cuvee-wax')), WHITE)).toBeGreaterThanOrEqual(7)
    expect(ratioOf(hex(token('--pd-cuvee-grey')), WHITE)).toBeGreaterThanOrEqual(4.5)
  })
})

describe('--pd-tone', () => {
  it('is the event hue at a fixed lightness, not a mix', () => {
    const { l, c } = toneDefinition()
    expect(l).toBeLessThanOrEqual(0.35)
    expect(c).toBeGreaterThan(0)
    expect(TONE).not.toMatch(/color-mix|#000|black/)
  })

  it.each(PAPERS)(
    'reaches 7 : 1 for the QR and 4.5 : 1 for text on %s, for every hue',
    (_name, paper) => {
      const { l, c } = toneDefinition()
      for (const h of HUES) {
        const tone = srgb({ l, c, h, alpha: 1 })
        expect(ratioOf(tone, paper), `hue ${h}`).toBeGreaterThanOrEqual(MIN_INK_CONTRAST)
        expect(ratioOf(tone, paper), `hue ${h}`).toBeGreaterThanOrEqual(4.5)
      }
    },
  )

  it('is what the QR is inked with when the host picks the event colour', () => {
    expect(TOKENS).toMatch(
      /\[data-ink='event'\] \[data-print-card\] \{\s*--pd-qr-ink: var\(--pd-tone\);/,
    )
  })

  it('shows what a mix with black would have done: 55 % of a yellow is under 7 : 1', () => {
    // The mock-up's `color-mix(color 55 %, #000)` on the swatch yellow, the reason the tone is fixed.
    const channels = [0xe8, 0xb5, 0x3a].map((v) => (v * 0.55) / 255) as unknown as Srgb
    expect(ratioOf(channels, WHITE)).toBeLessThan(MIN_INK_CONTRAST)
  })
})

/**
 * `--pd-on-color`: the ink on the event colour itself (the Quine band and free cell). It is white
 * or a near black by the colour's lightness. Held, over every hue, over the lightness scale at the
 * chroma of a vivid pick, and over the swatches of the workshop plus the e2e's colours, to the
 * 4.5 : 1 of text on the named colours, and 4 : 1 on the whole sweep (a lightness switch cannot do better
 * for every chroma at the crossover: the band's title is large, where WCAG asks 3 : 1).
 */
describe('--pd-on-color', () => {
  const rule =
    /--pd-on-color:\s*oklch\(from var\(--pd-color\) clamp\(([\d.]+), \(([\d.]+) - l\) \* 1000, 1\) 0 0\);/.exec(
      TOKENS,
    )
  const inkL = Number(rule?.[1])
  const switchL = Number(rule?.[2])
  const inkOn = (l: number): Srgb => {
    const ink = Math.min(1, Math.max(inkL, (switchL - l) * 1000))
    return srgb({ l: ink, c: 0, h: 0, alpha: 1 })
  }

  it('is declared as dark ink over light and white over dark', () => {
    expect(rule).not.toBeNull()
    expect(inkL).toBeLessThanOrEqual(0.15)
  })

  it('reaches 4 : 1 for every hue, chroma and lightness of the scale', () => {
    for (const h of HUES) {
      for (let l = 0.05; l <= 0.99; l += 0.01) {
        for (const c of [0, 0.05, 0.12]) {
          const ground = srgb({ l, c, h, alpha: 1 })
          expect(
            ratioOf(inkOn(l), ground),
            `l ${l.toFixed(2)} c ${c} hue ${h}`,
          ).toBeGreaterThanOrEqual(4)
        }
      }
    }
  })

  it.each(['#fff3a0', '#e8c200', '#14213d', '#e8b53a', '#ffffff', '#000000'])(
    'reads on the colour %s',
    (colour) => {
      const channels = hex(colour)
      // The lightness the browser derives from the hex: Oklab of the same sRGB.
      const l = oklabLightness(channels)
      expect(ratioOf(inkOn(l), channels)).toBeGreaterThanOrEqual(4.5)
    },
  )
})

/** Oklab lightness of an sRGB colour (CSS Color 4 matrices). */
const oklabLightness = ([r, g, b]: Srgb): number => {
  const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  const [lr, lg, lb] = [lin(r), lin(g), lin(b)] as const
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb)
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb)
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb)
  return 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
}
