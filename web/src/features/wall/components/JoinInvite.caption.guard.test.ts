import { expect, it } from 'vitest'
import source from './JoinInvite.module.css?raw'

/**
 * The words of the wall's join card inside a photo layout (carton audit, 03/12/2026) read like the
 * empty wall's QR side: the prompt in the carton's face, upright (Poiret One has no italic and the
 * browser slanted a hairline), the code in the mono face, the "ou tapez ... sur ..." address in the
 * body face (the carton faces draw hairline figures), nothing under `--text-xl`, and on a tag the
 * full ink rather than a softer one.
 */
const css = source.replace(/\/\*[\s\S]*?\*\//g, '')

const body = (selector: string): string =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => (m[1] ?? '').trim() === selector)
    .map((m) => m[2] ?? '')
    .join('\n')

it('sets the prompt in the carton face, upright', () => {
  expect(body('.prompt')).toMatch(/font-family:\s*var\(--font-carton\)/)
  expect(body('.prompt')).not.toMatch(/font-style:\s*italic/)
})

it('keeps the address in the body face', () => {
  expect(body('.address')).toMatch(/font-family:\s*var\(--font-sans\)/)
  expect(body('.address')).not.toMatch(/font-style:\s*italic/)
})

it.each(['.prompt', '.address'])('never sets the %s under --text-xl', (selector) => {
  expect(body(selector)).toMatch(/font-size:\s*max\(var\(--text-xl\),/)
})

it('writes the address on a clothesline tag in the full ink', () => {
  expect(body('.tag .address')).toMatch(/color:\s*var\(--wall-card-ink\);/)
})
