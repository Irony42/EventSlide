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
