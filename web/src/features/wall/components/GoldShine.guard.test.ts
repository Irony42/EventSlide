import { describe, expect, it } from 'vitest'
import css from './GoldShine.module.css?raw'

describe('GoldShine', () => {
  it('sweeps only under no-preference and only in the three gold ambiances', () => {
    const animated = css.slice(css.indexOf('@media (prefers-reduced-motion: no-preference)'))

    expect(css.indexOf('animation: shine-sweep')).toBeGreaterThan(
      css.indexOf('@media (prefers-reduced-motion: no-preference)'),
    )
    expect(animated).toContain("[data-event-ambiance='minuit']")
    expect(animated).toContain("[data-event-ambiance='champagne']")
    expect(animated).toContain("[data-event-ambiance='veillee']")
    expect(animated).not.toContain("[data-event-ambiance='flocons']")
  })

  it('moves only transform and opacity, and gives up at the still and cut rungs', () => {
    const keyframes = /@keyframes shine-sweep \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? ''

    expect(
      keyframes.match(/[a-z-]+(?=:)/g)?.filter((p) => !['opacity', 'transform'].includes(p)),
    ).toEqual([])
    expect(css).toContain("[data-wall-budget='still'] .shine::after")
    expect(css).toContain("[data-wall-budget='cut'] .shine::after")
  })
})

describe('GoldShine, the name keeps its glyphs', () => {
  it('never clips the heading with overflow: hidden, in any ambiance', () => {
    expect(css).not.toMatch(/overflow:\s*hidden/)
  })
})
