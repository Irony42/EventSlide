import { describe, expect, it } from 'vitest'
import { keepPunctuationWithWord } from './bookPunctuation'

/** `~` stands for the no-break space. The table of `src/domain/book/bookPunctuation.test.ts`, on the web's copy. */
const CASES = [
  ['Vive les mariés !', 'Vive les mariés~!'],
  ['Quoi ?', 'Quoi~?'],
  ['Au menu : gâteau ; champagne', 'Au menu~: gâteau~; champagne'],
  ['Il a dit « oui  » enfin', 'Il a dit «~oui~» enfin'],
  ['Bravo  !!', 'Bravo~!!'],
  ['Santé!', 'Santé!'],
  ['Ça, c’est une fête.', 'Ça, c’est une fête.'],
] as const

describe('punctuation in a caption (spec 53, P18)', () => {
  it.each(CASES)('keeps the line of %j', (typed, drawn) => {
    expect(keepPunctuationWithWord(typed)).toBe(drawn.replaceAll('~', String.fromCharCode(0xa0)))
  })
})
