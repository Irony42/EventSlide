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
]

const HUES = Array.from({ length: 72 }, (_, index) => index * 5)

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
