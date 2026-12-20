import { describe, expect, it } from 'vitest'
import { de } from './de'
import { en } from './en'
import { es } from './es'
import { fr } from './fr'
import { it as itLocale } from './it'
import { nl } from './nl'
import { pt } from './pt'

/** « Livre validé aujourd’hui à 10 h 14 · version 2 »: every language says the day by name, or writes it out, and the hour. */
const TABLES = { fr, en, de, es, it: itLocale, nl, pt }

describe('bookEditor.validatedAt', () => {
  for (const [locale, table] of Object.entries(TABLES)) {
    it(`${locale}: carries the hour and the version, and the day only when it is not today or yesterday`, () => {
      const say = table.bookEditor.validatedAt
      const today = say('today', '20 Dec', '10:14', 2)
      const yesterday = say('yesterday', '20 Dec', '10:14', 2)
      const other = say('on', '18 Dec', '10:14', 2)
      for (const text of [today, yesterday, other]) {
        expect(text).toContain('10:14')
        expect(text).toContain('2')
      }
      expect(today).not.toContain('Dec')
      expect(yesterday).not.toContain('Dec')
      expect(other).toContain('18 Dec')
      expect(new Set([today, yesterday, other]).size).toBe(3)
    })
  }
})
