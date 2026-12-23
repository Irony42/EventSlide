import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const css = readFileSync(join(__dirname, 'BookPageView.module.css'), 'utf8')
const declared = (name: string): number =>
  css.split('\n').filter((line) => line.startsWith(`.${name} {`)).length

describe('BookPageView.module.css', () => {
  it('declares the full-bleed band of a chapter opener once: the Collection draws its own band under another name', () => {
    // Two top-level `.band` rules made the later one (the Collection's, positioned from the top) override the earlier.
    expect(declared('band')).toBe(1)
    expect(declared('collectionBand')).toBe(1)
  })

  it('lets a double-page photograph be two pages wide, past the reset that holds every image to its box', () => {
    const rule = /^\.wideImage \{[^}]*\}/m.exec(css)![0]
    expect(rule).toContain('inline-size: 200%;')
    expect(rule).toContain('max-inline-size: none;')
  })
})
