import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const css = readFileSync(join(__dirname, 'BookPageView.module.css'), 'utf8')

/** The classes that have a rule of their own (a selector list of that class alone), once per rule. */
const ownRules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{/g)]
  .map((rule) => rule[1]!.trim())
  .filter((selector) => /^\.[\w-]+$/.test(selector))

describe('BookPageView.module.css', () => {
  it('gives no class two rules of its own: the later one silently restyles the first one’s element', () => {
    // Two `.sticker` rules (the mission label's and the Collection's) laid a white block over the Souvenir photographs,
    // as two `.band` rules once did. A class may still share a grouped rule and have one of its own.
    const twice = ownRules.filter((name, index) => ownRules.indexOf(name) !== index)

    expect(ownRules.length).toBeGreaterThan(50)
    expect(twice).toEqual([])
  })
})

describe('the closing words', () => {
  it('keep their lines on the closing page that carries a photograph', () => {
    const ending = readFileSync(join(__dirname, 'BookEnding.module.css'), 'utf8')

    expect(/^p\.row \{[^}]*\}/m.exec(ending)![0]).toContain('white-space: pre-line;')
  })
})

describe('the white band of a Polaroid', () => {
  it('is as wide as the photograph, in the page’s own width, so a name stays off the card’s edge', () => {
    // `--pad` is a share of the face; a CSS percentage would be of the card, and the names touched its edge.
    expect(css).toMatch(/inset-inline: calc\(var\(--pad\) \* 1cqw\)/)
    expect(css).not.toMatch(/var\(--pad\) \* 1%/)
  })

  it('keeps its size while its text shrinks to fit it', () => {
    // `--pt` is what the fit scales: a box measured in it would shrink with its own text and never hold it.
    const lines = /\.polaroidCaption,\s*\.polaroidMission,\s*\.polaroidName\s*\{([^}]*)\}/.exec(
      css,
    )![1]!
    const geometry = lines.split(';').filter((line) => /block-(size|end)/.test(line))

    expect(geometry).toHaveLength(2)
    for (const line of geometry) expect(line).not.toContain('var(--pt)')
  })

  it('lets a double-page photograph be two pages wide, past the reset that holds every image to its box', () => {
    const rule = /^\.wideImage \{[^}]*\}/m.exec(css)![0]
    expect(rule).toContain('inline-size: 200%;')
    expect(rule).toContain('max-inline-size: none;')
  })
})
