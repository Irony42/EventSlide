import { describe, expect, it } from 'vitest'
import { EVENT_LANGUAGES } from '../events/eventLanguage'
import { ENDING_TEXTS } from './bookEndingTexts'

describe('the words of the two last pages (spec 53, P8)', () => {
  it.each(EVENT_LANGUAGES)('%s: names who took the last photograph and when, or only when', (l) => {
    const words = ENDING_TEXTS[l]

    expect(words.lastPhoto('Zoé', '21:47')).toContain('Zoé')
    expect(words.lastPhoto('Zoé', '21:47')).toContain('21:47')
    expect(words.lastPhoto(null, '21:47')).not.toContain('null')
    expect(words.others(1)).not.toBe(words.others(2))
    expect(words.others(7)).toContain('7')
  })

  it.each([
    ['es', '1:18', 'a la 1:18'],
    ['es', '11:18', 'a las 11:18'],
    ['it', '1:18', 'all’1:18'],
    ['pt', '1h18', 'à 1h18'],
    ['pt', '21h18', 'às 21h18'],
  ] as const)('%s: says %s as the language does', (language, time, said) => {
    expect(ENDING_TEXTS[language].lastPhoto(null, time)).toContain(said)
  })
})

describe('the guests the thanks page does not name', () => {
  // Some gave no first name, others one the fonts do not carry: the words must be true of both.
  it.each([
    ['fr', 'un autre invité', '3 autres invités'],
    ['de', 'ein weiterer Gast', '3 weitere Gäste'],
    ['en', 'one other guest', '3 other guests'],
    ['es', 'otro invitado', 'otros 3 invitados'],
    ['it', 'un altro invitato', 'altri 3 invitati'],
    ['nl', 'nog een gast', 'nog 3 gasten'],
    ['pt', 'outro convidado', 'outros 3 convidados'],
  ] as const)('are counted as others, not as nameless: %s', (language, one, three) => {
    expect(ENDING_TEXTS[language].others(1)).toBe(one)
    expect(ENDING_TEXTS[language].others(3)).toBe(three)
  })
})
