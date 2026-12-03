import { describe, expect, it } from 'vitest'
import JOIN_CSS from './JoinPage.module.css?raw'

/** What the arrival's stylesheet promises a language of long words (jsdom lays nothing out). */
const declarationsOf = (css: string, selector: string): string => {
  const rule = new RegExp(`(?:^|\\})\\s*${selector.replace('.', '\\.')}\\s*\\{([^}]*)\\}`).exec(
    css.replace(/\/\*[\s\S]*?\*\//g, ''),
  )
  if (rule === null) throw new Error(`no rule for ${selector}`)
  return rule[1] ?? ''
}

describe('the arrival in German', () => {
  it('hyphenates the event name and the date, and balances the date over its lines', () => {
    // "Donnerstag, 31. Dezember / 2026" left a year alone on a line, and a long word broke mid-word.
    expect(declarationsOf(JOIN_CSS, '.name')).toMatch(/hyphens:\s*auto/)
    expect(declarationsOf(JOIN_CSS, '.date')).toMatch(/hyphens:\s*auto/)
    expect(declarationsOf(JOIN_CSS, '.date')).toMatch(/text-wrap:\s*balance/)
  })
})

describe('the arrival on a short phone (front audit, leftovers)', () => {
  // jsdom lays nothing out: the promise is in the stylesheet, as for the German words above.
  const SHORT = /@media \(max-height:\s*40rem\)\s*\{([\s\S]*?)\n\}/.exec(JOIN_CSS)

  it('drops the initials medallion at 320 x 568, and keeps a host logo', () => {
    expect(SHORT).not.toBeNull()
    expect(SHORT?.[1]).toMatch(/\.medallion:not\(\[data-logo\]\)\s*\{\s*display:\s*none/)
  })
})
