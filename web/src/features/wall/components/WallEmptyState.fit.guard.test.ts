import { expect, it } from 'vitest'
import source from './WallEmptyState.module.css?raw'

/**
 * The QR side of the empty wall may shrink inside its column (carton audit, 03/12/2026): its tracks
 * are `minmax(0, 1fr)` and the eyebrow wraps, or a nowrap line stretches the implicit column past the
 * screen edge at 1280x720 and below. The geometry itself is `wall-empty-fit.spec.ts`.
 */
const css = source.replace(/\/\*[\s\S]*?\*\//g, '')
const body = (selector: string): string =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => (m[1] ?? '').trim() === selector)
    .map((m) => m[2] ?? '')
    .join('\n')

it.each(['.side', '.join'])('gives %s a track that may shrink', (selector) => {
  expect(body(selector)).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)/)
  expect(body(selector)).toMatch(/min-inline-size:\s*0/)
})

it('lets the share eyebrow wrap instead of leaving its column', () => {
  expect(body('.shareEyebrow')).not.toMatch(/white-space:\s*nowrap/)
})
