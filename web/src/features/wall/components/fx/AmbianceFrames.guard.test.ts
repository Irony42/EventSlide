import { describe, expect, it } from 'vitest'
import raw from './AmbianceFrames.module.css?raw'
import page from '../../WallPage.tsx?raw'

/** The stylesheet without its comments, which name the very things the guards forbid. */
const frames = raw.replace(/\/\*[\s\S]*?\*\//g, '')

describe('the ambiance frames (Noces carton and gold corners, Cabaret gold frame, EventSlide halo)', () => {
  it('draws only while the ambient decor is mounted, and only for Noces, Cabaret and EventSlide', () => {
    const selectors = frames.match(/^\.frames[^{]*\{/gm) ?? []
    expect(selectors.length).toBeGreaterThan(0)
    for (const selector of selectors) {
      expect(selector).toContain("[data-fx-ambient='true']")
      expect(selector).toMatch(
        /\[data-event-ambiance='(noces|cabaret)'\]|:not\(\[data-event-ambiance\]\)/,
      )
    }
  })

  it('paints the carton and four corners of three gradients, with no rose and no raw colour', () => {
    expect(frames).toContain('--frames-carton: var(--fx-noces-petal)')
    expect(frames).toContain('--frames-gold: var(--fx-noces-gold)')
    const layers = frames
      .split('--frames-corners:')[1]!
      .split(';')[0]!
      .replace(/\s+/g, ' ')
      .split('no-repeat')
      .slice(0, -1)
    expect(layers).toHaveLength(12)
    for (const side of ['left', 'right'])
      for (const edge of ['top', 'bottom'])
        expect(
          layers.filter((l) => l.includes(` ${side} calc`) && l.includes(` ${edge} calc`)),
        ).toHaveLength(3)
    expect(frames).not.toMatch(/rose-svg|<svg/)
  })

  it('animates nothing (a still frame is the same at every level of the ladder)', () => {
    expect(frames).not.toMatch(/animation|transition|@keyframes|will-change/)
  })

  it('is hooked once, on the wall root', () => {
    expect(page).toContain("cx(styles['wall'], frames['frames'])")
  })

  it('gives the Noces spotlight photograph its own mat (padding, corners, inset line), no wrapper', () => {
    const rule = frames
      .split("[data-event-ambiance='noces']\n  [data-photo-id][data-motion]")[1]!
      .split('}')[0]!
    expect(rule).toContain('padding:')
    expect(rule).toContain('var(--frames-corners)')
    expect(rule).toContain('inset 0 0 0')
  })

  it('frames the Cabaret spotlight in a double gold band with an amber glow, and each tile in a gold line', () => {
    const spot = frames
      .split("[data-event-ambiance='cabaret']\n  [data-photo-id][data-motion]")[1]!
      .split('}')[0]!
    expect(spot).toContain('var(--frames-gold)')
    expect(spot).toContain('var(--frames-gold-deep)')
    expect(spot).toContain('var(--frames-glow)')
    const tile = frames
      .split("[data-event-ambiance='cabaret'] [data-photo-id]:not([data-motion]) {")[1]!
      .split('}')[0]!
    expect(tile).toContain('var(--frames-gold)')
  })

  it('wraps the EventSlide photographs in a lavender halo (the root look carries no ambiance attribute)', () => {
    expect(frames).toContain("[data-fx-ambient='true']:not([data-event-ambiance])")
    const spot = frames
      .split(':not([data-event-ambiance])\n  [data-photo-id][data-motion]')[1]!
      .split('}')[0]!
    expect(spot).toContain('var(--frames-halo)')
  })
})
