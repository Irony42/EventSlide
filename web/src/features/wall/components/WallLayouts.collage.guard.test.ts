import { describe, expect, it } from 'vitest'
import source from './WallLayouts.module.css?raw'

/** The collage's invitation column (front audit #9, spec 21 rule 19). */
const css = source.replace(/\/\*[\s\S]*?\*\//g, '')

const body = (selector: string): string =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => (m[1] ?? '').trim() === selector)
    .map((m) => m[2] ?? '')
    .join('\n')

describe('the collage beside its invitation', () => {
  it('keeps the invitation a quarter of the wall, so a short collage never pushes it under the top-centre pill', () => {
    // Whitespace-blind: Prettier folds the declaration over several lines.
    const declaration = body(".collage[data-invite='true']").replace(/\s+/g, '')
    expect(declaration).toContain(
      'grid-template-columns:repeat(var(--collage-columns,3),minmax(0,1fr))calc((100%-var(--space-2)*3)/4)',
    )
  })
})
