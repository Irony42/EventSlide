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
 * UX pass 07/12, H19: at 1366x768 the bar, centred in what the invitation leaves, sat on the caption
 * card and its help bubble hid the name. It stands above the caption's row: its bottom is the inset
 * plus a lift, never the inset alone.
 */
it('stands above the bottom caption row, not on it', () => {
  // The lift is the sum of these four steps (9.75rem), the room three caption rows need: a smaller
  // sum puts the bar back on the name at 1366x768.
  expect(bar).toMatch(
    /inset-block-end:\s*calc\(\s*var\(--wall-safe\)\s*\+\s*var\(--space-10\)\s*\+\s*var\(--space-8\)\s*\+\s*var\(--space-6\)/,
  )
})
