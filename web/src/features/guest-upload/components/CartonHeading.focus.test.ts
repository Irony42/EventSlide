import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * Front audit 03/12: the "Vos envois" title is visually hidden and takes focus from a script, so
 * its own ring (a box-shadow on a clipped 1px box) was never seen. WCAG 2.4.7: the head, which is
 * drawn, shows the focus ring while the title holds focus. Read as text because no jsdom layout
 * tells a ring that is seen from one that is clipped.
 */
const css = readFileSync(`${__dirname}/CartonHeading.module.css`, 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
)

describe('CartonHeading focus indicator (WCAG 2.4.7)', () => {
  it('draws the focus ring on the visible head while its title is focused', () => {
    const rule = /\.head:has\(\s*>\s*h2:focus-visible\s*\)\s*\{([^{}]*)\}/.exec(css)
    expect(rule, 'a .head:has(> h2:focus-visible) rule').not.toBeNull()
    expect(rule?.[1]).toMatch(/box-shadow:\s*var\(--focus-ring\)/)
  })
})
