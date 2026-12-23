import { describe, expect, it } from 'vitest'
import { de } from './de'
import { en } from './en'
import { es } from './es'
import { fr } from './fr'
import { it as italian } from './it'
import { nl } from './nl'
import { pt } from './pt'

/**
 * The length of a join code is a setting (`JOIN_CODE_LENGTH`, 6 to 10), so no sentence may state one:
 * the hint under the field used to say "six" to a guest holding an eight-character card.
 */
const A_LENGTH = /\d|\b(six|sechs|seis|sei|zes|eight|huit|acht|ocho|otto|oito)\b/i

describe('the hint of the join code', () => {
  it.each(Object.entries({ fr, de, en, es, it: italian, nl, pt }))(
    'states no number of characters in %s',
    (_language, table) => {
      expect(table.join.codeHint).not.toMatch(A_LENGTH)
    },
  )
})
