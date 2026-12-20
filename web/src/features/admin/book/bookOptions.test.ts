import { describe, expect, it } from 'vitest'
import { guestbookChoiceOf, optionsOf, type BookChoices, type BookLimits } from './bookOptions'

const CHOICES: BookChoices = {
  title: 'Mariage',
  subtitle: '',
  style: 'classique',
  cover: 'auto',
  opener: 'auto',
  all: true,
  length: 'medium',
  showAuthors: false,
  showCaptions: false,
  guestbook: false,
  guestbookObject: 'auto',
  print: false,
  printPreset: 'standard',
  timeline: true,
  hourFooter: true,
  endpapers: 'none',
  missions: false,
  retouch: true,
}
const LIMITS: BookLimits = {
  photos: 60,
  messages: 0,
  maxPhotos: 200,
  maxMessages: 50,
  printOffered: false,
}

describe('optionsOf, the curve of the evening (spec 49, PR 5)', () => {
  it('sends the curve from sixty photographs, and the hour footer as chosen', () => {
    expect(optionsOf(CHOICES, LIMITS)).toMatchObject({ timeline: true, hourFooter: true })
  })

  it('sends no curve under sixty photographs, even when it was ticked before', () => {
    expect(optionsOf(CHOICES, { ...LIMITS, photos: 59 })).toMatchObject({ timeline: false })
  })

  it('sends no curve when it is not ticked', () => {
    expect(optionsOf({ ...CHOICES, timeline: false }, LIMITS)).toMatchObject({ timeline: false })
  })
})

describe('the guest book object in the options', () => {
  it('sends the object chosen, and nothing for the style’s own', () => {
    const base = { ...CHOICES, guestbook: true }
    expect(
      optionsOf({ ...base, guestbookObject: 'cards' }, { ...LIMITS, messages: 3 }),
    ).toMatchObject({
      includeGuestbook: true,
      guestbook: 'cards',
    })
    expect(optionsOf(base, { ...LIMITS, messages: 3 }).guestbook).toBeUndefined()
    expect(optionsOf(base, LIMITS).includeGuestbook).toBe(false)
  })

  it('reads a stored choice, and auto for an absent or unknown one', () => {
    expect(guestbookChoiceOf('pencil')).toBe('pencil')
    expect(guestbookChoiceOf(undefined)).toBe('auto')
    expect(guestbookChoiceOf('nonsense')).toBe('auto')
  })
})
