import { describe, expect, it } from 'vitest'
import raw from './AmbianceFrames.module.css?raw'
import page from '../../WallPage.tsx?raw'

/** The stylesheet without its comments, which name the very things the guards forbid. */
const frames = raw.replace(/\/\*[\s\S]*?\*\//g, '')

describe('the Noces frames (carton and thin gold corners, version B)', () => {
  it('draws only while the ambient decor is mounted, and only for Noces', () => {
    const selectors = frames.match(/^\.frames[^{]*\{/gm) ?? []
    expect(selectors.length).toBeGreaterThan(0)
    for (const selector of selectors) {
      expect(selector).toContain("[data-fx-ambient='true']")
      expect(selector).toContain("[data-event-ambiance='noces']")
    }
  })

  it('paints the carton and four corners of nine gradients, with no rose and no raw colour', () => {
    expect(frames).toContain('--frames-carton: var(--fx-noces-petal)')
    expect(frames).toContain('--frames-gold: var(--fx-noces-gold)')
    const layers = frames
      .split('background:')[1]!
      .split('}')[0]!
      .replace(/\s+/g, ' ')
      .split('no-repeat')
      .slice(0, -1)
    expect(layers).toHaveLength(36)
    for (const side of ['left', 'right'])
      for (const edge of ['top', 'bottom'])
        expect(
          layers.filter((l) => l.includes(` ${side} calc`) && l.includes(` ${edge} calc`)),
        ).toHaveLength(9)
    expect(frames).not.toMatch(/rose-svg|<svg/)
  })

  it('animates nothing (a still frame is the same at every level of the ladder)', () => {
    expect(frames).not.toMatch(/animation|transition|@keyframes|will-change/)
  })

  it('is hooked once, on the wall root', () => {
    expect(page).toContain("cx(styles['wall'], frames['frames'])")
  })
})
