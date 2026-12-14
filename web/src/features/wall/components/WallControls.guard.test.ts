import { expect, it } from 'vitest'
import source from './WallControls.module.css?raw'

/**
 * The owner's bar must not cover the invitation (front audit #8): at 1280 and 1366 the corner card
 * reaches past the bar's centred spot and the bar hid its "sur 127.0.0.1…" line. The bar is centred in
 * what the card's reservation leaves, the same `--wall-chrome-inline-*` the layouts and the caption read.
 */
const css = source.replace(/\/\*[\s\S]*?\*\//g, '')

const bar = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .filter((m) => (m[1] ?? '').trim() === '.bar')
  .map((m) => m[2] ?? '')
  .join('\n')

it('keeps clear of the end side the invitation card reserves', () => {
  expect(bar).toMatch(/inset-inline-end:\s*var\(--wall-chrome-inline-end/)
})

it('keeps clear of the start side the invitation card reserves', () => {
  expect(bar).toMatch(/inset-inline-start:\s*var\(--wall-chrome-inline-start/)
})

/**
 * The bar sits on the bottom edge of the safe area. The 07/12 lift above the caption row (H19) left
 * the buttons floating in the middle of the photo and Pierre asked for them back at the bottom
 * (14/12): the bottom is the inset alone, with no lift added. The e2e
 * `tests/e2e/journeys/wall-owner-bar.spec.ts` measures it on a real wall.
 */
it('sits on the bottom edge of the safe area, not lifted', () => {
  expect(bar).toMatch(/inset-block-end:\s*var\(--wall-safe\)\s*;/)
})
