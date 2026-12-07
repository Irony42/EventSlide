import { expect, it } from 'vitest'
import empty from './components/WallEmptyState.module.css?raw'
import qr from './components/JoinQr.module.css?raw'
import page from './WallPage.module.css?raw'

/**
 * A portrait screen, a TV turned on its side (UX pass 07/12, H16). Geometry is the browser's, so these
 * pin the rules that make the two screens work there: the empty wall stacks its carton and its QR and
 * gives the QR a size up, and the spotlight lights its letterbox with the photograph's own blur
 * instead of leaving it black. Landscape screens, and every visual baseline, take none of them.
 */
const strip = (sheet: string): string => sheet.replace(/\/\*[\s\S]*?\*\//g, '')

/** The declarations of `selector` inside the last `@media (orientation: portrait)` block of a sheet. */
const portraitRule = (sheet: string, selector: string): string => {
  const css = strip(sheet)
  const at = css.lastIndexOf('@media (orientation: portrait)')
  if (at === -1) return ''
  const block = css.slice(at)
  return [...block.matchAll(/([^{}@]+)\{([^{}]*)\}/g)]
    .filter((m) => (m[1] ?? '').trim() === selector)
    .map((m) => m[2] ?? '')
    .join('\n')
}

it('stacks the empty wall in one column on a portrait screen, after the narrow-screen rules', () => {
  const css = strip(empty)
  expect(css.lastIndexOf('@media (orientation: portrait)')).toBeGreaterThan(
    css.indexOf('@media (max-width: 1500px)'),
  )
  expect(portraitRule(empty, '.empty')).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)\s*;/)
  expect(portraitRule(empty, '.empty')).toMatch(/grid-template-rows:\s*minmax\(0,\s*1fr\)\s+auto/)
})

it('makes the QR bigger on a portrait empty wall through the variable JoinQr reads', () => {
  expect(portraitRule(empty, '.empty')).toMatch(/--wall-qr-lg-max:/)
  expect(strip(qr)).toMatch(/max-inline-size:\s*var\(--wall-qr-lg-max/)
})

it('lights the spotlight letterbox with the photograph on a plain dark portrait screen only', () => {
  const css = strip(page)
  const at = css.lastIndexOf('@media (orientation: portrait)')
  const rule = css
    .slice(at)
    .match(/\.wall\[data-wall-layout='spotlight'\][^{]*\{[^{}]*--wall-ambient:\s*block/)
  const selector = rule?.[0] ?? ''
  expect(selector).not.toBe('')
  // A named ambiance, a venue photograph, a light ground and a machine that shed its effects keep theirs.
  for (const kept of [
    ':not([data-event-ambiance]),',
    "[data-event-ambiance='custom'][data-ambiance-ground='dark']",
    ':not([data-venue-ground])',
    "[data-wall-budget='cut']",
  ]) {
    expect(selector.replace(/\s+/g, '')).toContain(kept)
  }
})
