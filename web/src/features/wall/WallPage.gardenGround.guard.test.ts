import { describe, expect, it } from 'vitest'
import css from './WallPage.module.css?raw'

/**
 * Art review of 12/12: the three garden ambiances repaint their ground and their mosaic only while their
 * ambient layer is mounted (a frozen wall keeps the ambiance's own look), and never over a host's own photograph.
 */
const blockOf = (head: string): string => {
  const at = css.indexOf(head)
  expect(at, `no rule starts with ${head}`).toBeGreaterThanOrEqual(0)
  return css.slice(at, css.indexOf('\n}\n', at))
}

/** The rule that makes the join tile solid where the decor would show through its glass. */
const SOLID_TILE = ".wall[data-fx-ambient='true'] :is([data-slot='tile'], [data-slot='cell'])"

describe('the garden ambiances on the wall (WallPage.module.css)', () => {
  it.each(['champs', 'riviera'])(
    '%s: its ground changes with the ambient layer, off a venue photograph',
    (key) => {
      const block = blockOf(
        `.wall[data-fx-ambient='true'][data-event-ambiance='${key}']:not([data-venue-ground])`,
      )
      expect(block).toContain('--wall-ground:')
      expect(block).toContain('var(--ambiance-ground)')
    },
  )

  it('guinguette: its warm ground goes with the animated string only, off a venue photograph', () => {
    const block = blockOf(
      ".wall[data-fx-garland='hidden'][data-event-ambiance='guinguette']:not([data-venue-ground]) {\n  --guinguette-veil-top",
    )
    expect(block).toContain('--fx-guinguette-kraft')
  })

  it('the mosaic of the three: a hairline instead of the dashed frame, a faded caption instead of a bar', () => {
    for (const part of ["[data-slot='tile']", 'figcaption']) {
      const at = css.indexOf(`)[data-wall-layout='mosaic']\n  ${part} {`)
      expect(at, part).toBeGreaterThan(0)
      const head = css.slice(Math.max(0, at - 220), at)
      for (const key of ['guinguette', 'riviera', 'champs'])
        expect(head).toContain(`data-event-ambiance='${key}'`)
      expect(head).toContain("data-fx-ambient='true'")
    }
    expect(css).toMatch(/figcaption \{[^}]*linear-gradient\(\s*0deg/)
  })

  it('every festive decor: the join tile is solid, so no ground art (branches, cracks, an envelope, roses) shows inside it', () => {
    // Art review 12/12: dark lines of the painted ground ran behind the QR through the tile's glass.
    expect(blockOf(SOLID_TILE)).toMatch(/background:\s*var\(--surface-raised\);/)
  })

  it('riviera: the join tile and the corner card are solid, so no sail shows through them', () => {
    // Art review 12/12: the far sail showed as a small triangle through the glass of the join tile.
    const tile = blockOf(SOLID_TILE)
    expect(tile).toMatch(/background:\s*var\(--surface-raised\);/)
    const corner = blockOf(
      ".wall[data-fx-ambient='true'][data-event-ambiance='riviera'] [data-slot='corner']",
    )
    expect(corner).toContain('figcaption')
    // The scrim keeps its tone, laid on an opaque ground colour.
    expect(corner).toMatch(/var\(--surface-scrim\)\),\s*var\(--surface-base\);/)
  })

  it('riviera: the left edge of the ground fades into the slate, where the terrace is cut by the screen', () => {
    const block = blockOf(
      ".wall[data-fx-ambient='true'][data-event-ambiance='riviera']:not([data-venue-ground])",
    )
    const first = block.slice(
      block.indexOf('--wall-ground:'),
      block.indexOf('),\n    linear-gradient('),
    )
    expect(first).toContain('90deg')
    expect(first).toContain('var(--surface-base) 80%')
  })

  it('the spotlight leaves the Guinguette a band for the string, never under a challenge banner', () => {
    const at = css.indexOf("[data-event-ambiance='guinguette'][data-wall-layout='spotlight']")
    expect(at).toBeGreaterThan(0)
    const rule = css.slice(at, css.indexOf('}', at))
    expect(rule).toContain("[data-wall-chrome~='top']")
    expect(rule).toContain('inset-block-start: 6vh')
  })
})
