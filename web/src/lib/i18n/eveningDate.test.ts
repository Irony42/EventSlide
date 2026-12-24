import { describe, expect, it } from 'vitest'
import { de } from './de'
import { en } from './en'
import { es } from './es'
import { fr } from './fr'
import { it as italian } from './it'
import { nl } from './nl'
import { pt } from './pt'

/** The sentences about who is told are written for one guest or for several (spec 54). */
describe('the sentences about the guests a new date writes to', () => {
  it.each(Object.entries({ fr, de, en, es, it: italian, nl, pt }))(
    'count one and several apart in %s',
    (_language, table) => {
      const text = table.eveningDate
      for (const say of [text.willMail, text.saveAndTell]) {
        expect(say(3)).toContain('3')
        expect(say(1)).not.toContain('3')
      }
      expect(text.willMailLater(3, 'WHEN')).toContain('3')
      expect(text.willMailLater(3, 'WHEN')).toContain('WHEN')
      expect(text.willMailLater(1, 'WHEN')).toContain('WHEN')
    },
  )
})
