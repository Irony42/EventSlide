import { describe, expect, it } from 'vitest'
import { MISSION_OCCASIONS, missionIdeas } from './missionIdeas'

/**
 * French typography for the French ideas. `frTypography.test.ts` reads `fr.ts` only and does not
 * see this module, so the same rules are held here: a no-break space before `: ; ! ?` and inside
 * « », and the typographic apostrophe (an editor draws a straight one and a curly one alike).
 */
const NO_BREAK = String.fromCharCode(0xa0)
const frenchIdeas = MISSION_OCCASIONS.flatMap((occasion) =>
  missionIdeas('fr', occasion).map((idea) => idea.text),
)

describe('the French mission ideas', () => {
  it('have sentences to judge', () => {
    expect(frenchIdeas).toHaveLength(56)
  })

  it('never use the straight apostrophe', () => {
    for (const text of frenchIdeas) expect(text, text).not.toContain("'")
  })

  it('put a no-break space before : ; ! ? and inside « », never a plain one', () => {
    for (const text of frenchIdeas) {
      expect(text, text).not.toMatch(/ [:;!?»]/)
      expect(text, text).not.toMatch(/«(?!\u00a0)/u)
      expect(text, text).not.toMatch(new RegExp(`[^${NO_BREAK}][:;!?»]`, 'u'))
    }
  })
})
