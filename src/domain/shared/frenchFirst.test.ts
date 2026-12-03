import { describe, expect, it } from 'vitest'
import { withFrenchFirst } from './frenchFirst'

describe('withFrenchFirst', () => {
  it('writes the first of the month « 1er » in French', () => {
    expect(withFrenchFirst('1 décembre 2026', 'fr')).toBe('1er décembre 2026')
    expect(withFrenchFirst('mardi 1 décembre', 'fr')).toBe('mardi 1er décembre')
  })

  it('leaves the other days, the other languages and a lone « 1 » alone', () => {
    expect(withFrenchFirst('11 décembre 2026', 'fr')).toBe('11 décembre 2026')
    expect(withFrenchFirst('21 décembre 2026', 'fr')).toBe('21 décembre 2026')
    expect(withFrenchFirst('1 décembre 2026', 'en')).toBe('1 décembre 2026')
    expect(withFrenchFirst('1 2026', 'fr')).toBe('1 2026')
  })
})
