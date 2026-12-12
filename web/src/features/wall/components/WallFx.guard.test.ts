import { describe, expect, it } from 'vitest'
import layouts from './WallLayouts.module.css?raw'
import slide from './SlideLayer.module.css?raw'
import empty from './WallEmptyState.module.css?raw'
import end from './WallEndScreen.module.css?raw'
import moment from './WallMidnightMoment.module.css?raw'
import page from '../WallPage.module.css?raw'

describe('the festive layers are not hidden by a ground', () => {
  it('every scene that lays a full ground reads --wall-layer-ground first', () => {
    for (const css of [layouts, slide, empty, end]) {
      expect(css).not.toMatch(/background:\s*var\(--wall-ground\)/)
      expect(css).toContain('var(--wall-layer-ground, var(--wall-ground))')
    }
  })

  it('the wall lets that ground through while the ambient layer is mounted', () => {
    expect(page).toMatch(/\[data-fx-ambient='true'\]\s*\{\s*--wall-layer-ground:\s*transparent/)
  })

  it('the wall hides a static garland through the registry attribute, only while the decor is mounted', () => {
    for (const key of ['veillee', 'guinguette'])
      expect(page).toContain(`.wall[data-fx-garland='hidden'][data-event-ambiance='${key}']`)
  })

  it('the leaving slide stays whole under the arriving one, so the ground never shows through a crossfade', () => {
    // Art review 12/12: two layers fading against each other let the garland and the ground art through.
    expect(slide).toMatch(/\.front\s*\{[^}]*z-index:\s*1/)
    expect(slide).toMatch(
      /\.slide:not\(\.front\)\s*\{\s*transition-delay:\s*calc\(var\(--wall-transition/,
    )
  })

  it('the midnight veil mixes a colour, not the --wall-ground shorthand', () => {
    expect(moment).not.toMatch(/color-mix\([^)]*--wall-ground/)
  })
})
