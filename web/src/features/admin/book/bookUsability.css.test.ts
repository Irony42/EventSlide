import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/** jsdom lays nothing out: what the captures showed is held here by the rules that decide it. */
const sheet = (name: string): string => readFileSync(join(__dirname, name), 'utf8')

/** The declarations of every rule with exactly this selector, comments left out. */
const rules = (css: string, selector: string): string =>
  css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('}')
    .filter((block) => block.split('{').at(-2)?.trim() === selector)
    .map((block) => block.split('{').at(-1))
    .join('\n')

describe('the editor’s tabs', () => {
  const css = sheet('BookEditor.module.css')

  it('never slide out of sight on a screen: only the phone’s row scrolls', () => {
    const screenRules = css.split('@container editor (max-width: 40rem)')[0]!
    expect(rules(screenRules, '.tabs')).not.toMatch(/overflow-x|nowrap/)
  })

  it('take a row of their own up to 100 rem of page, where the German names do not fit beside the actions', () => {
    const block = css.split('@container book (min-width: 40.0625rem) and (max-width: 100rem)')[1]
    expect(block).toBeDefined()
    expect(rules(block!, '.tabs')).toMatch(/flex-basis: 100%/)
  })
})

describe('the tags beside a text of the book', () => {
  it('write on a surface, never on the veil of a dialog', () => {
    const tag = rules(sheet('BookTexts.module.css'), '.tag')
    expect(tag).toMatch(/background: var\(--surface-base\)/)
    expect(tag).not.toMatch(/--surface-dim|--surface-scrim/)
  })
})

describe('the large view of the book', () => {
  it('takes the whole window, with no ceiling of its own', () => {
    const big = rules(sheet('BookBigView.module.css'), '.big.big')
    expect(big).toMatch(/max-inline-size: 100%/)
    expect(big).toMatch(/max-block-size: 100%/)
    expect(sheet('BookBigView.module.css')).not.toMatch(/\b\d+rem\s*,\s*calc|min\(\d+/)
  })
})

describe('the atelier with enlarged text', () => {
  it('says so after the rules it overrides: a media block earlier in the file loses to them', () => {
    const css = sheet('BookPage.module.css')
    const at = css.indexOf('@media (max-height: 39.99rem)')
    for (const base of ['\n.preview {', '\n.action {', '\n.stage {']) {
      expect(css.indexOf(base)).toBeGreaterThan(-1)
      expect(css.indexOf(base)).toBeLessThan(at)
    }
  })

  it('pins neither the preview nor the build bar on a screen short for its text', () => {
    const block = sheet('BookPage.module.css').split('@media (max-height: 39.99rem)')[1]
    expect(block).toBeDefined()
    const short = block!.split('@container book (min-width: 44rem)')[0]!
    expect(rules(short, '.preview')).toMatch(/position: static/)
    expect(rules(short, '.action')).toMatch(/position: static/)
  })
})
