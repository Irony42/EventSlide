import { describe, expect, it } from 'vitest'
import source from './JoinInvite.module.css?raw'

/**
 * The words of the wall's join card inside a photo layout (carton audit, 03/12/2026) read like the
 * empty wall's QR side: the carton's face, never a synthetic italic (Poiret One has no italic and
 * the browser slanted a hairline), never under `--text-xl`, and on a tag the full ink rather than a
 * softer one.
 */
const css = source.replace(/\/\*[\s\S]*?\*\//g, '')

const body = (selector: string): string =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => (m[1] ?? '').trim() === selector)
    .map((m) => m[2] ?? '')
    .join('\n')

describe.each(['.prompt', '.address'])('the %s of the join card', (selector) => {
  it('is set in the carton’s face, upright', () => {
    expect(body(selector)).toMatch(/font-family:\s*var\(--font-carton\)/)
    expect(body(selector)).not.toMatch(/font-style:\s*italic/)
  })

  it('is never smaller than --text-xl', () => {
    expect(body(selector)).toMatch(/font-size:\s*max\(var\(--text-xl\),/)
  })
})

it('writes the address on a clothesline tag in the full ink', () => {
  expect(body('.tag .address')).toMatch(/color:\s*var\(--wall-card-ink\);/)
})
