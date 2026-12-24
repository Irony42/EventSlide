import { describe, expect, it } from 'vitest'
import { TRIM_PT } from './draw/context'
import { album, drawAll, renderInputOf, type FixtureSetup } from './testing/renderFixtures'

const big = (width: number, height: number) =>
  album(30, (i) => (i < 6 ? 4 : 0)).map((photo) => ({
    ...photo,
    width,
    height,
    autoFocal: { x: 0.25, y: 0.5 },
  }))

const setup = (width: number, height: number, style: 'classique' | 'noir'): FixtureSetup => ({
  photos: big(width, height),
  options: { style },
  captions: () => 'Une première danse dont on se souviendra longtemps, sous les guirlandes',
})

const hero = (page: { template: string }): boolean => page.template.startsWith('bleed')

describe.each(['classique', 'noir'] as const)('%s: the whole pages (spec 53, P12)', (style) => {
  it('draw the words on the photograph, on the right-hand face of the double page only, with no number', async () => {
    const input = await renderInputOf(setup(4000, 3000, style))
    const pages = await drawAll(input, { strict: true, only: hero })
    const spread = pages.filter((p) => p.name.includes('bleedSpread'))
    expect(spread.map((p) => p.name.replace(/^\d+:/, ''))).toEqual([
      'bleedSpreadleft',
      'bleedSpreadright',
    ])
    expect(spread[0]!.trace).toEqual([])
    expect(spread[1]!.trace.map((t) => t.text).sort()).toEqual([expect.any(String), 'Zoë'].sort())
    expect(pages.length).toBeGreaterThan(2)
    for (const page of pages) {
      expect(page.trace.some((t) => /^\d+$/.test(t.text)), page.name).toBe(false)
      for (const text of page.trace) expect(text.x + text.w).toBeLessThanOrEqual(TRIM_PT * 0.94)
    }
  }, 60_000)
})

describe('a photograph a whole page would crop too much (spec 53, P12)', () => {
  it('is drawn whole, with its words under it on the paper', async () => {
    const input = await renderInputOf(setup(4000, 3000, 'classique'))
    // The host replaced it: the plan keeps its template, the drawing follows the new shape.
    const changed = {
      ...input,
      pageTexts: async (page: Parameters<typeof input.pageTexts>[0]) => ({
        ...(await input.pageTexts(page)),
        heroPhoto: { width: 3000, height: 6000 },
      }),
    }
    const pages = await drawAll(changed, { strict: true, only: hero })
    for (const page of pages) {
      const printed = page.ornaments.filter((o) => o.kind === 'print')
      expect(page.ornaments.filter((o) => o.kind === 'bleed'), page.name).toHaveLength(0)
      if (page.name.endsWith('left')) {
        expect(printed).toHaveLength(0)
        expect(page.trace).toEqual([])
        continue
      }
      expect(printed).toHaveLength(1)
      // The first name stands at the foot of its box, on the shared foot line, as the preview sets it.
      const name = page.trace.find((t) => t.text === 'Zoë')!
      expect(name.y + name.h).toBeCloseTo(0.88 * TRIM_PT, 0)
      for (const text of page.trace) {
        expect(text.y).toBeGreaterThanOrEqual(printed[0]!.y + printed[0]!.h - 0.5)
      }
    }
  }, 60_000)
})
