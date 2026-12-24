import { describe, expect, it } from 'vitest'
import navCss from './EventNav.module.css?raw'

/**
 * Revue UX 07/12, H6: the owner's menu is some 1120 px tall, and it used to scroll inside its own
 * frame on every laptop, with « Après la soirée » and « Réglages » off-screen and no cue. jsdom has
 * no layout, so what is pinned is the rule: in a window shorter than the menu it is a column of
 * the page (no inner scroll), and only a taller window keeps it pinned.
 */
describe('the event menu on a laptop', () => {
  const block = (query: string): string => {
    const start = navCss.indexOf(`@media ${query} {`)
    expect(start).toBeGreaterThan(-1)
    return navCss.slice(start, navCss.indexOf('\n}\n', start))
  }

  it('is pinned with its own scroll only as a base, and leaves the page to scroll in short windows', () => {
    expect(navCss).toMatch(/\.nav \{[^}]*position: sticky;[^}]*overflow-y: auto;/)
    const short = block('(min-width: 64.0625rem) and (max-height: 75rem)')
    // The menu opened over a workshop scrolls in its own panel: only the column is concerned.
    expect(short).toContain('.nav:not(.inDrawer)')
    expect(short).toContain('position: static;')
    expect(short).toContain('max-block-size: none;')
    expect(short).toContain('overflow-y: visible;')
  })
})
