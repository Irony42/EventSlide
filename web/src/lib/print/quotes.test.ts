import { describe, expect, it } from 'vitest'
import { QUOTES, quotesOf } from './quotes'

describe('quotesOf', () => {
  it('knows the seven languages of the invitation', () => {
    expect(Object.keys(QUOTES).sort()).toEqual(['de', 'en', 'es', 'fr', 'it', 'nl', 'pt'])
  })

  it('marks French with a no-break space inside the guillemets, and English with curly quotes', () => {
    expect(quotesOf('fr')).toEqual(['«\u00a0', '\u00a0»'])
    expect(quotesOf('en')).toEqual(['“', '”'])
  })

  it('falls back to French for a language it does not know', () => {
    expect(quotesOf('xx')).toEqual(quotesOf('fr'))
  })
})
