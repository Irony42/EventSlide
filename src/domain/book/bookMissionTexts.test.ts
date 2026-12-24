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

  const page = (missionId: string, ...ids: string[]) => ({
    missionId,
    slots: ids.map((photoId) => ({ photoId })),
  })

  it('counts from the plan, and from the double page when the plan says nothing of the mission', () => {
    const plan = {
      missionChapters: [{ missionId: 'a', answers: 14 }],
      pages: [page('a', 'h'), page('a', 'p', 'q'), page('b', 'r'), page('b', 's', 't')],
    }
    expect(missionCountsOf(plan, 'a')).toEqual({ total: 14, others: 11 })
    expect(missionCountsOf(plan, 'b')).toEqual({ total: 3, others: 0 })
    expect(missionCountsOf({ pages: [] }, undefined)).toEqual({ total: 0, others: 0 })
  })

  it('counts the photograph of the opening as shown, once, whether or not the sheet repeats it', () => {
    const answers = [{ missionId: 'a', answers: 4 }]
    const apart = { missionChapters: answers, pages: [page('a', 'h'), page('a', 'p', 'q', 'r')] }
    const repeated = { missionChapters: answers, pages: [page('a', 'h'), page('a', 'h', 'p', 'q')] }
    expect(missionCountsOf(apart, 'a')).toEqual({ total: 4, others: 0 })
    expect(missionCountsOf(repeated, 'a')).toEqual({ total: 4, others: 1 })
  })
})
