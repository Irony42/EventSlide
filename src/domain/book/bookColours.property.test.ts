import { describe, expect, it } from 'vitest'
import { accentPalette } from '../events/eventTheme'
import {
  contrastOfHex,
  legibleAccent,
  luminanceOfHex,
  MIN_TEXT_CONTRAST,
  oklchToHex,
} from './bookColours'
import { BOOK_STYLES } from './bookOptionsV2'
import { resolveBookColours } from './bookStyles'

/** Every hue of the wheel, every 5 degrees (spec 46, 4.4 and 7.0). */
const HUES = Array.from({ length: 72 }, (_, i) => i * 5)

/** Papers a style may have that none of the first three has: the black of Album noir and its neighbours. */
const DARK_PAPERS = [
  { paper: '#111111', ink: '#f2ede4' },
  { paper: '#171412', ink: '#efe9dd' },
  { paper: '#1f1d1b', ink: '#f6f1e7' },
  { paper: '#0b0b0d', ink: '#ffffff' },
] as const

describe('legibleAccent, whichever way the paper goes', () => {
  it.each(BOOK_STYLES)('reads at 4.5:1 on the paper of %s for every hue', (style) => {
    for (const hue of HUES) {
      const colours = resolveBookColours(style, hue)
      expect(
        contrastOfHex(colours.accentText, colours.paper),
        `${style} ${hue}`,
      ).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST)
    }
  })

  it.each(DARK_PAPERS)(
    'lightens on a dark paper ($paper) until it reads at 4.5:1, and stays 3:1 off the ink',
    ({ paper, ink }) => {
      for (const hue of HUES) {
        const chroma = accentPalette(hue).accent.c
        const accent = legibleAccent(hue, paper, chroma)

        expect(contrastOfHex(accent, paper), `${paper} ${hue}`).toBeGreaterThanOrEqual(
          MIN_TEXT_CONTRAST,
        )
        expect(
          contrastOfHex(accent, ink),
          `${paper} ${hue} against its ink`,
        ).toBeGreaterThanOrEqual(3)
        expect(luminanceOfHex(accent), `${paper} ${hue}`).toBeGreaterThan(luminanceOfHex(paper))
      }
    },
  )

  it('darkens on a light paper and lightens on a dark one: the same accent goes two ways', () => {
    const chroma = accentPalette(250).accent.c

    const onIvory = luminanceOfHex(legibleAccent(250, '#f8f5ef', chroma))
    const onBlack = luminanceOfHex(legibleAccent(250, '#111111', chroma))

    expect(onBlack).toBeGreaterThan(onIvory)
  })

  it('does not move a tone that already reads, on a dark paper either', () => {
    expect(contrastOfHex(oklchToHex({ l: 0.55, c: 0.15, h: 150 }), '#000000')).toBeGreaterThan(
      MIN_TEXT_CONTRAST,
    )
    expect(legibleAccent(150, '#000000', 0.15)).toBe(oklchToHex({ l: 0.55, c: 0.15, h: 150 }))
  })
})
