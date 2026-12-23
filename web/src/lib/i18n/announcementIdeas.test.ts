import { describe, expect, it } from 'vitest'
import { SUPPORTED_LOCALES } from './locale'
import { TRANSLATIONS } from './testing/allTables'

/**
 * The ready-made texts a host may take for an announcement (spec 21). Each is a short word for the
 * button and a sentence for the room (spec 54, 1.11). Once sent the sentence is an announcement's own
 * text, which the server holds to one line of eighty characters.
 */
describe('announcement ideas', () => {
  it.each(SUPPORTED_LOCALES)(
    '%s offers five card ideas and three discreet ones, each sentence short enough to send as it is',
    (locale) => {
      const { ideas, ideasDiscreet } = TRANSLATIONS[locale].announcement

      expect(ideas).toHaveLength(5)
      expect(ideasDiscreet).toHaveLength(3)
      for (const { label, text } of [...ideas, ...ideasDiscreet]) {
        expect(label.length).toBeGreaterThan(0)
        expect([...text].length).toBeLessThanOrEqual(80)
        expect(text).not.toMatch(/[\r\n]/)
      }
    },
  )

  it.each(SUPPORTED_LOCALES)(
    '%s never puts the word on the button on the wall: the room reads a sentence',
    (locale) => {
      const { ideas, ideasDiscreet } = TRANSLATIONS[locale].announcement

      for (const { label, text } of [...ideas, ...ideasDiscreet]) {
        expect(text).not.toBe(label)
        expect(text.split(/\s+/u).length).toBeGreaterThanOrEqual(3)
      }
    },
  )

  it.each(SUPPORTED_LOCALES)('%s gives no two ideas the same button or sentence', (locale) => {
    const { ideas, ideasDiscreet } = TRANSLATIONS[locale].announcement
    for (const list of [ideas, ideasDiscreet]) {
      expect(new Set(list.map((idea) => idea.label)).size).toBe(list.length)
    }
    const texts = [...ideas, ...ideasDiscreet].map((idea) => idea.text)

    expect(new Set(texts).size).toBe(texts.length)
  })
})
