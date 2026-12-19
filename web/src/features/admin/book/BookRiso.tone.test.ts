import { describe, expect, it } from 'vitest'
import { RISO_TONE_MATRIX } from './BookRiso'

/**
 * Mirrors of the domain (the web app does not import `src/domain`): `RISO_TOKENS` and `toneLevel` in
 * `src/domain/book/bookRiso.ts`, which `duotone` in `src/infrastructure/media/book/bookImages.ts` prints with.
 */
const RISO_TOKENS = { paper: '#efeee8', blue: '#2f4bb8' } as const
const toneLevel = (grey: number): number => 0.92 * Math.pow(grey, 0.95)

const channels = (hex: string): readonly [number, number, number] => [
  parseInt(hex.slice(1, 3), 16) / 255,
  parseInt(hex.slice(3, 5), 16) / 255,
  parseInt(hex.slice(5, 7), 16) / 255,
]

/** What the preview's last matrix makes of a level that is the same in the three channels. */
const preview = (level: number): readonly number[] => {
  const v = RISO_TONE_MATRIX.trim().split(/\s+/).map(Number)
  return [0, 1, 2].map((row) => {
    const r = v.slice(row * 5, row * 5 + 5)
    return (r[0]! + r[1]! + r[2]!) * level + r[4]!
  })
}

/** What the PDF prints for that level (`duotone` in bookImages.ts): from the blue to the paper. */
const pdf = (level: number): readonly number[] => {
  const blue = channels(RISO_TOKENS.blue)
  const paper = channels(RISO_TOKENS.paper)
  return [0, 1, 2].map((c) => blue[c]! + (paper[c]! - blue[c]!) * level)
}

describe('the Riso preview tints a photograph as the PDF prints it', () => {
  it.each([
    ['a black', 0],
    ['a mid grey', 0.5],
    ['a white', 1],
  ])('%s gets the same colour in the preview and in the PDF', (_name, grey) => {
    const level = toneLevel(grey)
    const shown = preview(level)
    const printed = pdf(level)
    for (let c = 0; c < 3; c += 1) expect(shown[c]).toBeCloseTo(printed[c]!, 2)
  })

  it('prints a shadow in the blue and a highlight close to the paper, never the other way round', () => {
    const [shadowRed] = preview(toneLevel(0))
    const [highlightRed] = preview(toneLevel(1))
    expect(shadowRed).toBeLessThan(highlightRed!)
  })
})
