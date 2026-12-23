import { expect, it } from 'vitest'
import source from './WallEmptyState.module.css?raw'

/**
 * Under a full-HD screen the QR side of the empty wall takes the width its content needs and the
 * carton gives way (carton audit, 03/12/2026): its tracks may shrink, and the share label stays on ONE
 * line (a short label between two rules: wrapped, the rules float at mid-height) at a tighter tracking
 * and with shorter rules. From 1500 up the sheet is the approved one, untouched. The geometry itself is
 * `wall-empty-fit.spec.ts`.
 */
const css = source.replace(/\/\*[\s\S]*?\*\//g, '')
const narrow = css.slice(css.indexOf('@media (max-width: 1500px)'))
const body = (sheet: string, selector: string): string =>
  [...sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => (m[1] ?? '').replace(/@media[^{]*/, '').trim() === selector)
    .map((m) => m[2] ?? '')
    .join('\n')

it('only changes the layout under 1500px', () => {
  expect(narrow.startsWith('@media (max-width: 1500px)')).toBe(true)
  expect(css.slice(0, css.indexOf('@media'))).not.toMatch(/fit-content/)
})

it.each(['.side', '.join'])('gives %s a track that may shrink on a narrow screen', (selector) => {
  expect(body(narrow, selector)).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)/)
  expect(body(narrow, selector)).toMatch(/min-inline-size:\s*0/)
})

it('gives the QR side the width it needs and tightens the label, never wrapping it', () => {
  expect(body(narrow, '.empty')).toMatch(
    /grid-template-columns:\s*minmax\(0,\s*1fr\)\s+fit-content/,
  )
  expect(body(narrow, '.side .shareEyebrow')).toMatch(/letter-spacing/)
  expect(body(css, '.shareEyebrow')).toMatch(/white-space:\s*nowrap/)
})

it('lays a draft’s wall out below the preparation banner, with a QR a short screen can hold', () => {
  const prep = body(css, '.empty[data-preparation]')
  expect(prep).toMatch(/padding-block:\s*calc\(var\(--wall-banner\)/)
  expect(prep).toMatch(/--wall-banner:\s*calc\(var\(--text-lg\)/)
  expect(css).toMatch(
    /@media \(orientation: landscape\) \{\s*\.empty\[data-preparation='held'\] \{\s*--wall-qr-lg-max:/,
  )
})
