import { describe, expect, it } from 'vitest'
import { MISSION_TEXTS, missionCountsOf } from './bookMissionTexts'

describe('the words around a mission', () => {
  it.each(Object.entries(MISSION_TEXTS))(
    '%s: a label, a count of one and of many, and what is left out',
    (_l, words) => {
      expect(words.kicker).not.toBe('')
      expect(words.answers(1)).toContain('1')
      expect(words.answers(7)).toContain('7')
      expect(words.answers(1)).not.toBe(words.answers(7).replace('7', '1'))
      expect(words.others(2)).toContain('2')
    },
  )

  it('writes French the way the book is written: « réponse » for one, « autres » for many', () => {
    expect(MISSION_TEXTS.fr.answers(1)).toBe('1 réponse')
    expect(MISSION_TEXTS.fr.answers(5)).toBe('5 réponses')
    expect(MISSION_TEXTS.fr.others(1)).toBe('et 1 autre')
    expect(MISSION_TEXTS.fr.others(3)).toBe('et 3 autres')
  })

  it('counts from the plan, and from the page when the plan says nothing of the mission', () => {
    const plan = { missionChapters: [{ missionId: 'a', answers: 14 }] }
    expect(missionCountsOf(plan, 'a', 12)).toEqual({ total: 14, others: 2 })
    expect(missionCountsOf(plan, 'b', 5)).toEqual({ total: 5, others: 0 })
    expect(missionCountsOf({}, undefined, 4)).toEqual({ total: 4, others: 0 })
  })
})
