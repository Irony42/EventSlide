import { describe, expect, it } from 'vitest'
import { de } from './de'
import { en } from './en'
import { es } from './es'
import { fr } from './fr'
import { it as italian } from './it'
import { nl } from './nl'
import { pt } from './pt'

describe('the moderation shortcuts speak the words of the buttons (spec 55, 3.2)', () => {
  it.each(Object.entries({ fr, de, en, es, it: italian, nl, pt }))('%s', (locale, table) => {
    const { shortcutsLine, publish, reject, hide, undo } = table.moderation
    const said = (key: string, button: string) =>
      expect(shortcutsLine).toContain(`${key} ${button.toLocaleLowerCase(locale)}`)

    said('P', publish)
    // German writes the nouns of a phrase with their capital: compared without the case.
    said('R', reject)
    expect(shortcutsLine.toLocaleLowerCase(locale)).toContain(`h ${hide.toLocaleLowerCase(locale)}`)
    said('Z', undo)
  })
})
