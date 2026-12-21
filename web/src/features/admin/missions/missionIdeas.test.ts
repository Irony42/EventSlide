import { describe, expect, it } from 'vitest'
import { THEME_AMBIANCES } from '../../../design-system/eventTheme'
import { characterCount } from '../../../lib/characters'
import { SUPPORTED_LOCALES } from '../../../lib/i18n/locale'
import {
  MISSION_OCCASIONS,
  isIdeaPresent,
  missionIdeas,
  occasionForAmbiance,
  toSingleLine,
} from './missionIdeas'

/** The server's rule for a mission prompt (`MissionPrompt`): one line, 60 characters, counted in code points. */
const MAX_PROMPT = 60

describe('the mission ideas', () => {
  it.each(SUPPORTED_LOCALES)('%s has eight ideas for each of the seven occasions', (locale) => {
    expect(MISSION_OCCASIONS).toHaveLength(7)
    for (const occasion of MISSION_OCCASIONS) {
      expect(missionIdeas(locale, occasion), `${locale}/${occasion}`).toHaveLength(8)
    }
  })

  it.each(SUPPORTED_LOCALES)(
    '%s: every idea is a line the server would accept as it stands',
    (locale) => {
      for (const occasion of MISSION_OCCASIONS) {
        for (const { text } of missionIdeas(locale, occasion)) {
          // Folded the way the server folds it: an idea that changed would never be "present".
          expect(toSingleLine(text), text).toBe(text)
          expect(characterCount(text), text).toBeGreaterThan(0)
          expect(characterCount(text), text).toBeLessThanOrEqual(MAX_PROMPT)
        }
      }
    },
  )

  it.each(SUPPORTED_LOCALES)('%s: no idea is offered twice within an occasion', (locale) => {
    for (const occasion of MISSION_OCCASIONS) {
      const texts = missionIdeas(locale, occasion).map((idea) => idea.text)
      expect(new Set(texts).size, `${locale}/${occasion}`).toBe(texts.length)
    }
  })

  it('asks the same ideas of the same people in every language', () => {
    // An idea is adapted, not translated word for word, but a group idea stays a group idea:
    // the first approved photo ticking it for everybody is part of what the host is offered.
    for (const occasion of MISSION_OCCASIONS) {
      const french = missionIdeas('fr', occasion).map((idea) => idea.scope)
      for (const locale of SUPPORTED_LOCALES) {
        expect(
          missionIdeas(locale, occasion).map((idea) => idea.scope),
          `${locale}/${occasion}`,
        ).toEqual(french)
      }
    }
  })

  it('does not hand the same sentence to two occasions', () => {
    for (const locale of SUPPORTED_LOCALES) {
      const texts = MISSION_OCCASIONS.flatMap((occasion) =>
        missionIdeas(locale, occasion).map((idea) => idea.text),
      )
      expect(new Set(texts).size, locale).toBe(texts.length)
    }
  })

  it('keeps a group idea in portée "event" and leaves the others to each guest', () => {
    const wedding = missionIdeas('fr', 'wedding')
    expect(wedding.find((idea) => idea.text === 'La première danse')?.scope).toBe('event')
    expect(wedding.find((idea) => idea.text === 'Un selfie avec les mariés')?.scope).toBe('guest')
  })
})

describe('the occasion a panel opens on', () => {
  it('answers for every ambiance', () => {
    for (const ambiance of THEME_AMBIANCES) {
      expect(MISSION_OCCASIONS, ambiance).toContain(occasionForAmbiance(ambiance))
    }
  })

  it('reads the wedding look as a wedding and the year-end looks as the year-end festivities', () => {
    expect(occasionForAmbiance('noces')).toBe('wedding')
    for (const ambiance of ['veillee', 'flocons', 'minuit', 'champagne'] as const) {
      expect(occasionForAmbiance(ambiance), ambiance).toBe('season')
    }
  })

  it('opens on "any occasion" for every other look, the two seasonal ones with no occasion included', () => {
    for (const ambiance of THEME_AMBIANCES) {
      if (['noces', 'veillee', 'flocons', 'minuit', 'champagne'].includes(ambiance)) continue
      expect(occasionForAmbiance(ambiance), ambiance).toBe('any')
    }
  })
})

describe('an idea the host already has', () => {
  const idea = { text: 'La première danse', scope: 'event' } as const

  it('is recognised by the server’s comparison: folded text, exact equality', () => {
    expect(isIdeaPresent(idea, ['un selfie', 'La première danse'])).toBe(true)
    expect(isIdeaPresent(idea, ['La  première\tdanse'])).toBe(true)
  })

  it('is not recognised by a different case, which the server would accept as a new mission', () => {
    expect(isIdeaPresent(idea, ['la première danse'])).toBe(false)
  })

  it('is absent from an empty list', () => {
    expect(isIdeaPresent(idea, [])).toBe(false)
  })
})
