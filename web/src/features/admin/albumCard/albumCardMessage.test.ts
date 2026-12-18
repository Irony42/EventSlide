import { describe, expect, it } from 'vitest'
import { TRANSLATIONS } from '../../../lib/i18n/testing/allTables'

const NAME = 'Camille & Sacha'
const URL_SHOWN = 'https://photos.example.test/g/le-jeton-du-lien'
const UNTIL = '20 juillet 2026'

describe('the message to the guests, in the seven languages', () => {
  it('carries the event’s name as written, the address and the day it closes', () => {
    for (const [locale, table] of Object.entries(TRANSLATIONS)) {
      const message = table.albumCard.message(NAME, URL_SHOWN, UNTIL)

      expect(message, locale).toContain(NAME)
      expect(message, locale).toContain(URL_SHOWN)
      expect(message, locale).toContain(UNTIL)
    }
  })

  it('ends the line that holds the address with it, so a chat app links it whole', () => {
    for (const [locale, table] of Object.entries(TRANSLATIONS)) {
      const line = table.albumCard
        .message(NAME, URL_SHOWN, UNTIL)
        .split('\n')
        .find((candidate) => candidate.includes(URL_SHOWN))

      expect(line?.endsWith(URL_SHOWN), locale).toBe(true)
    }
  })

  it('is not the French sentence in the other six languages', () => {
    const french = TRANSLATIONS.fr.albumCard.title
    for (const [locale, table] of Object.entries(TRANSLATIONS)) {
      if (locale !== 'fr') expect(table.albumCard.title, locale).not.toBe(french)
    }
  })
})
