import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { GAUGE_WARNING_RATIO } from '../../../domain/site/serverHealth'

/**
 * The gauge's warning ratio exists twice, because `web` may not import the domain: once in
 * `serverHealth.ts` (what colours the server's own figures) and once in the shared charts (what colours a
 * `Meter`). One number, two files: this reads the web one as source and holds it to the domain's.
 */
describe('the gauge warning ratio', () => {
  it('is the same in the shared Meter and in the domain', () => {
    const source = readFileSync(
      join(process.cwd(), 'web/src/features/site/stats/charts/chartScale.ts'),
      'utf8',
    )
    const found = /export const GAUGE_WARNING_RATIO = ([0-9.]+)/.exec(source)
    expect(found, 'the web constant is declared').not.toBeNull()
    expect(Number(found?.[1])).toBe(GAUGE_WARNING_RATIO)
  })
})
